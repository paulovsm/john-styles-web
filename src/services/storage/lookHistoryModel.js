/**
 * Look history: pure model (no Firebase).
 *
 * Builds, sanitises and validates the append-only events stored under
 * users/{uid}/historyEvents/{eventId}, computes deterministic ids, and derives
 * read-time views (per-item stats, co-occurrence, day context) from a list of
 * events. Writing lives in lookHistoryService.js; everything here is testable
 * without Firestore.
 *
 * Principles (see docs/look-history.md):
 *   - A signal is not a fact: shown != chosen != worn. Every type maps to a
 *     confidence level and no derivation claims more than its type proves.
 *   - Events are the only source of truth. Aggregates are derived on read and
 *     are never written by the client.
 *   - Context is whitelisted field by field. Event titles, the calendar
 *     headline, coordinates, city, prompts, photos and descriptions never
 *     reach an event, whatever the caller passes in.
 */

export const HISTORY_SCHEMA_VERSION = 1;
export const HISTORY_COLLECTION = 'historyEvents';

/**
 * Version of the daily outfit algorithm (utils/outfitOfTheDay.js) whose output
 * suggestion_shown records. Bump it whenever the picker changes, so a past
 * suggestion can be replayed against the code that produced it. Lives here
 * until the picker exports its own constant.
 */
export const OOTD_ALGORITHM_NAME = 'ootd';
// v2: rule layers + deterministic scoring and local-date seed (PR #35).
export const OOTD_ALGORITHM_VERSION = 2;

/** Types emitted by the v1 instrumentation. */
export const EMITTED_TYPES = Object.freeze([
    'suggestion_shown',
    'tryon_opened',
    'tryon_generated',
    'outfit_saved',
    'gallery_saved',
    'item_added',
    'item_updated',
    'item_removed',
    'profile_snapshot',
    'wardrobe_snapshot',
]);

/** Reserved: part of the schema, rules and derivations, with no emitter yet. */
export const RESERVED_TYPES = Object.freeze([
    'suggestion_swapped',
    'worn_confirmed',
    'look_feedback',
]);

export const EVENT_TYPES = Object.freeze([...EMITTED_TYPES, ...RESERVED_TYPES]);

export const LOOK_SOURCES = Object.freeze(['daily', 'chat_john', 'saved_outfit', 'manual']);
export const SURFACES = Object.freeze(['dashboard', 'tryon', 'wardrobe', 'chat', 'system']);
export const ORIGINS = Object.freeze(['live', 'backfill']);
export const TRYON_OUTCOMES = Object.freeze(['ok', 'failed', 'limit']);
export const WEATHER_CONDITIONS = Object.freeze(['clear', 'cloudy', 'fog', 'rain', 'snow', 'storm']);
export const WORN_COVERAGES = Object.freeze(['full', 'partial']);
export const FEEDBACK_VALUES = Object.freeze(['like', 'dislike']);
export const FEEDBACK_SCOPES = Object.freeze(['look', 'item']);

/** Item edits worth an item_updated event (photo or name edits are not). */
export const TRACKED_ITEM_FIELDS = Object.freeze(['category', 'type', 'colors', 'styles', 'brand']);

export const MAX_LOOK_ITEMS = 12;
export const MAX_SNAPSHOT_ITEMS = 500;
const MAX_TAGS = 5;
const MAX_TAG_LENGTH = 40;
const MAX_NAME_LENGTH = 120;
const MAX_BRAND_LENGTH = 80;
const MAX_ID_LENGTH = 128;

/** Every top-level field an event carries; absent blocks are written as null. */
export const EVENT_FIELDS = Object.freeze([
    'schemaVersion', 'type', 'origin', 'createdAt', 'clientAt',
    'localDate', 'localHour', 'timezone', 'app', 'profileVersion',
    'journeyId', 'parentEventId',
    'look', 'context', 'algorithm', 'wardrobe', 'item', 'profile', 'snapshot',
    'worn', 'swap', 'feedback',
]);

/** The block each type requires (validated here and, coarsely, in the rules). */
const REQUIRED_BLOCKS = Object.freeze({
    suggestion_shown: ['look', 'algorithm'],
    suggestion_swapped: ['look', 'swap'],
    tryon_opened: ['look'],
    tryon_generated: ['look'],
    outfit_saved: ['look'],
    gallery_saved: ['look'],
    worn_confirmed: ['look', 'worn'],
    look_feedback: ['feedback'],
    item_added: ['item'],
    item_updated: ['item'],
    item_removed: ['item'],
    profile_snapshot: ['profile'],
    wardrobe_snapshot: ['snapshot'],
});

/**
 * How much each type proves. Derived, never stored:
 *   exposure < intent < endorsement < confirmed.
 * Lifecycle and snapshot events are facts about the wardrobe, not taste.
 */
const CONFIDENCE = Object.freeze({
    suggestion_shown: 'exposure',
    suggestion_swapped: 'exposure',
    tryon_opened: 'intent',
    tryon_generated: 'intent',
    outfit_saved: 'endorsement',
    gallery_saved: 'endorsement',
    look_feedback: 'endorsement',
    worn_confirmed: 'confirmed',
});

export function confidenceOf(type) {
    return CONFIDENCE[type] || null;
}

// ── Small sanitisers ───────────────────────────────────────────────────────

function cleanString(value, max) {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed ? trimmed.slice(0, max) : null;
}

function cleanId(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
    const id = cleanString(value, MAX_ID_LENGTH);
    // Firestore document ids cannot contain "/" — and a wardrobe id never does.
    return id && !id.includes('/') ? id : null;
}

function cleanTags(values) {
    if (!Array.isArray(values)) return [];
    const out = [];
    for (const value of values) {
        const tag = cleanString(value, MAX_TAG_LENGTH);
        if (tag && !out.includes(tag)) out.push(tag);
        if (out.length >= MAX_TAGS) break;
    }
    return out;
}

function cleanInt(value, min, max) {
    const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
    if (typeof n !== 'number' || !Number.isFinite(n)) return null;
    const rounded = Math.round(n);
    return rounded >= min && rounded <= max ? rounded : null;
}

function oneOf(value, allowed) {
    return allowed.includes(value) ? value : null;
}

/** Ids deduplicated with order preserved, invalid ones dropped, capped. */
export function normalizeItemIds(ids, max = MAX_LOOK_ITEMS) {
    if (!Array.isArray(ids)) return [];
    const out = [];
    for (const raw of ids) {
        const id = cleanId(raw);
        if (id && !out.includes(id)) out.push(id);
        if (out.length >= max) break;
    }
    return out;
}

// ── Ids and hashes ─────────────────────────────────────────────────────────

/**
 * cyrb53: fast, synchronous 53-bit string hash. Synchronous on purpose: the
 * suggestion's event id must exist when the dashboard builds the try-on
 * navigation state. Collisions are irrelevant at per-user volumes.
 */
export function hash53(str) {
    let h1 = 0xdeadbeef;
    let h2 = 0x41c6ce57;
    for (let i = 0; i < str.length; i++) {
        const ch = str.charCodeAt(i);
        h1 = Math.imul(h1 ^ ch, 2654435761);
        h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

/** Identity of a combination, independent of order: same pieces, same lookId. */
export function computeLookId(itemIds) {
    const ids = normalizeItemIds(itemIds);
    if (ids.length === 0) return null;
    return `lk_${hash53([...ids].sort().join('\u0001'))}`;
}

/**
 * Deterministic id of a daily suggestion: one per (day, combination,
 * algorithm version, swap position). Re-renders, reloads and other devices
 * produce the same id, and the create-only rule rejects the second write.
 */
export function suggestionEventId({ localDate, lookId, algorithmVersion = OOTD_ALGORITHM_VERSION, swapIndex = 0 }) {
    return `sug_${localDate}_${hash53(`${lookId}|${algorithmVersion}|${swapIndex}`)}`;
}

export function profileSnapshotEventId(profileVersion) {
    return `prof_${profileVersion}`;
}

export function wardrobeSnapshotEventId(localDate) {
    return `snap_${String(localDate).slice(0, 7)}`;
}

export function dailyJourneyId(localDate) {
    return `daily_${localDate}`;
}

export function randomId() {
    const c = globalThis.crypto;
    if (c?.randomUUID) return c.randomUUID();
    // Fallback for old browsers: not cryptographic, only needs to be unique.
    return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`;
}

export function newJourneyId(prefix) {
    return `${prefix}_${randomId()}`;
}

export function newEventId() {
    return `ev_${randomId()}`;
}

// ── Time ───────────────────────────────────────────────────────────────────

const pad = (n) => String(n).padStart(2, '0');

/** YYYY-MM-DD in the device's own timezone (never UTC). */
export function localDateOf(date = new Date()) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function currentTimezone() {
    try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
    } catch {
        return null;
    }
}

/** When an item id is a Date.now() timestamp, the moment it was catalogued. */
export function addedAtFromId(id) {
    if (typeof id !== 'string' || !/^\d{13}$/.test(id)) return null;
    const ms = Number(id);
    // Sanity window: 2020-01-01 .. 2100-01-01.
    if (ms < 1577836800000 || ms > 4102444800000) return null;
    return new Date(ms).toISOString();
}

// ── Items ──────────────────────────────────────────────────────────────────

/** Sample-closet pieces: the user does not own them, so they never enter history. */
export function isDemoItem(item) {
    if (!item) return false;
    return item.demo === true || (typeof item.id === 'string' && item.id.startsWith('sample-'));
}

/** Minimal per-piece snapshot carried by look events. */
export function slimItem(item) {
    return {
        id: cleanId(item?.id),
        category: cleanString(item?.category, MAX_TAG_LENGTH),
        type: cleanString(item?.type, MAX_TAG_LENGTH),
        colors: cleanTags(item?.colors),
        styles: cleanTags(item?.styles),
    };
}

/** Fuller snapshot for lifecycle events: never description, image or prompt. */
export function lifecycleSnapshot(item) {
    const taxonomyVersion = cleanInt(item?.taxonomyVersion, 0, 1000);
    return {
        ...slimItem(item),
        name: cleanString(item?.name, MAX_NAME_LENGTH),
        brand: cleanString(item?.brand, MAX_BRAND_LENGTH),
        taxonomyVersion,
    };
}

/** Fields among TRACKED_ITEM_FIELDS whose value differs between two versions. */
export function changedTrackedFields(before, after) {
    const norm = (field, item) => {
        const value = item?.[field];
        if (field === 'colors' || field === 'styles') return JSON.stringify(cleanTags(value));
        return JSON.stringify(cleanString(value, 200));
    };
    return TRACKED_ITEM_FIELDS.filter((field) => norm(field, before) !== norm(field, after));
}

/** Size and composition of the real (non-demo) wardrobe. */
export function wardrobeSummary(items) {
    const real = (Array.isArray(items) ? items : []).filter((item) => item && !isDemoItem(item));
    const byCategory = {};
    for (const item of real) {
        const category = cleanString(item.category, MAX_TAG_LENGTH) || 'unknown';
        byCategory[category] = (byCategory[category] || 0) + 1;
    }
    return { size: real.length, byCategory };
}

// ── Blocks ─────────────────────────────────────────────────────────────────

/**
 * The look block. Returns null — and the event is skipped — when there is no
 * real piece or when any piece is a demo sample (a fictional combination says
 * nothing about the user's wardrobe).
 *
 * @param {Object} p
 * @param {Array} p.items - wardrobe items in the look, in display order
 * @param {string} p.source - daily | chat_john | saved_outfit | manual
 * @param {number} [p.swapIndex]
 * @param {Array<string>|null} [p.baseItemIds] - ids the look started from (the
 *   requested pre-selection); when given, diff = final vs base
 * @param {string|null} [p.outcome] - tryon_generated only
 * @param {Object|null} [p.refs] - { outfitId?, galleryId? }
 */
export function buildLook({ items, source, swapIndex = 0, baseItemIds = null, outcome = null, refs = null } = {}) {
    const list = (Array.isArray(items) ? items : []).filter(Boolean);
    if (list.length === 0 || list.some(isDemoItem)) return null;

    const itemIds = normalizeItemIds(list.map((item) => item.id));
    if (itemIds.length === 0) return null;
    const byId = new Map(list.map((item) => [cleanId(item.id), item]));

    let diff = null;
    if (Array.isArray(baseItemIds)) {
        const base = normalizeItemIds(baseItemIds.filter((id) => !String(id).startsWith('sample-')), 50);
        diff = {
            addedItemIds: itemIds.filter((id) => !base.includes(id)),
            removedItemIds: base.filter((id) => !itemIds.includes(id)).slice(0, MAX_LOOK_ITEMS),
        };
    }

    let cleanRefs = null;
    if (refs && typeof refs === 'object') {
        const outfitId = cleanId(refs.outfitId);
        const galleryId = cleanId(refs.galleryId);
        if (outfitId || galleryId) cleanRefs = { outfitId: outfitId || null, galleryId: galleryId || null };
    }

    return {
        lookId: computeLookId(itemIds),
        itemIds,
        items: itemIds.map((id) => slimItem(byId.get(id))),
        source: oneOf(source, LOOK_SOURCES) || 'manual',
        swapIndex: cleanInt(swapIndex, 0, 1000) ?? 0,
        diff,
        outcome: oneOf(outcome, TRYON_OUTCOMES),
        refs: cleanRefs,
    };
}

/**
 * The day's context, built from a strict whitelist. `dailyContext` is the
 * calendar response as the client receives it — it carries event titles and
 * a headline that names the key event, and neither may ever be stored.
 *
 * @param {Object} p
 * @param {Object} [p.weather] - useWeather() state
 * @param {Object} [p.dailyContext] - useDailyContext() state
 */
export function buildContext({ weather, dailyContext } = {}) {
    const ready = weather?.status === 'ready';
    const connected = dailyContext?.connected === true;
    const events = dailyContext?.events;
    return {
        tempC: ready ? cleanInt(weather.tempC, -80, 70) : null,
        weatherCondition: ready ? oneOf(weather.condition, WEATHER_CONDITIONS) : null,
        hemisphere: ready ? oneOf(weather.hemisphere, ['N', 'S']) : null,
        calendar: {
            connected,
            hasEvents: connected && Array.isArray(events) ? events.length > 0 : null,
            occasion: connected ? cleanString(dailyContext.occasion, 60) : null,
            formality: connected ? cleanInt(dailyContext.formality, 1, 5) : null,
        },
    };
}

export function buildAlgorithm({ seed, version = OOTD_ALGORITHM_VERSION, name = OOTD_ALGORITHM_NAME } = {}) {
    return {
        name: cleanString(name, 40) || OOTD_ALGORITHM_NAME,
        version: cleanInt(version, 0, 1000000) ?? OOTD_ALGORITHM_VERSION,
        seed: cleanString(seed, 80),
        explain: null,
    };
}

/** The profile fields that shape taste. bodyType and free text never enter. */
export function profileFields(profile) {
    return {
        stylePreference: cleanString(profile?.stylePreference, 40),
        styleArchetypes: cleanTags(profile?.styleArchetypes ?? profile?.archetypes).slice(0, MAX_TAGS),
        favoriteColors: cleanTags(profile?.favoriteColors),
        dislikes: cleanTags(profile?.dislikes),
        occasions: cleanTags(profile?.occasions),
    };
}

/** Short hash of the taste-shaping profile; null when there is no profile. */
export function computeProfileVersion(profile) {
    if (!profile || typeof profile !== 'object') return null;
    const fields = profileFields(profile);
    const canonical = JSON.stringify({
        stylePreference: fields.stylePreference,
        styleArchetypes: [...fields.styleArchetypes].sort(),
        favoriteColors: [...fields.favoriteColors].sort(),
        dislikes: [...fields.dislikes].sort(),
        occasions: [...fields.occasions].sort(),
    });
    return hash53(canonical).slice(-12);
}

export function buildItemBlock(item, { addedAt = null, addedAtSource = null, changedFields = null } = {}) {
    return {
        snapshot: lifecycleSnapshot(item),
        addedAt: typeof addedAt === 'string' ? addedAt : null,
        addedAtSource: oneOf(addedAtSource, ['event', 'id_timestamp']),
        changedFields: Array.isArray(changedFields)
            ? changedFields.filter((field) => TRACKED_ITEM_FIELDS.includes(field))
            : null,
        reason: null,
    };
}

export function buildWardrobeSnapshot(items) {
    const real = (Array.isArray(items) ? items : []).filter((item) => item && !isDemoItem(item));
    return {
        items: real.slice(0, MAX_SNAPSHOT_ITEMS).map((item) => ({
            ...slimItem(item),
            brand: cleanString(item.brand, MAX_BRAND_LENGTH),
            addedAt: addedAtFromId(item.id),
        })).filter((entry) => entry.id),
    };
}

// ── Event ──────────────────────────────────────────────────────────────────

/**
 * Assembles a complete event. Every field in EVENT_FIELDS is present (null
 * when not applicable) so the rules can check the shape with hasOnly/hasAll.
 * `createdAt` is a placeholder here; the service writes serverTimestamp().
 *
 * @param {string} type
 * @param {Object} parts
 * @param {Date} [parts.now]
 */
export function buildEvent(type, parts = {}) {
    const now = parts.now instanceof Date ? parts.now : new Date();
    const app = parts.app || {};
    return {
        schemaVersion: HISTORY_SCHEMA_VERSION,
        type,
        origin: oneOf(parts.origin, ORIGINS) || 'live',
        createdAt: null,
        clientAt: now.toISOString(),
        localDate: typeof parts.localDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parts.localDate)
            ? parts.localDate
            : localDateOf(now),
        localHour: now.getHours(),
        timezone: parts.timezone === undefined ? currentTimezone() : cleanString(parts.timezone, 64),
        app: {
            build: cleanString(app.build, 40),
            experience: oneOf(app.experience, ['legacy', 'universal']),
            surface: oneOf(app.surface, SURFACES) || 'system',
        },
        profileVersion: cleanString(parts.profileVersion, 32),
        journeyId: cleanString(parts.journeyId, 80),
        parentEventId: cleanString(parts.parentEventId, 80),
        look: parts.look ?? null,
        context: parts.context ?? null,
        algorithm: parts.algorithm ?? null,
        wardrobe: parts.wardrobe ?? null,
        item: parts.item ?? null,
        profile: parts.profile ?? null,
        snapshot: parts.snapshot ?? null,
        worn: parts.worn ?? null,
        swap: parts.swap ?? null,
        feedback: parts.feedback ?? null,
    };
}

/** Reserved builders (no emitter yet): the next UI PR only wires buttons. */
export function buildWornBlock({ coverage = 'full', plannedLookId = null } = {}) {
    return {
        coverage: oneOf(coverage, WORN_COVERAGES) || 'full',
        plannedLookId: cleanString(plannedLookId, 40),
    };
}

export function buildSwapBlock() {
    return { reason: null };
}

export function buildFeedbackBlock({ value, scope = 'look', itemId = null } = {}) {
    return {
        value: oneOf(value, FEEDBACK_VALUES),
        scope: oneOf(scope, FEEDBACK_SCOPES) || 'look',
        itemId: scope === 'item' ? cleanId(itemId) : null,
    };
}

/**
 * Validates an event before it is written. Mirrors firestore.rules and adds
 * the per-type checks the rules keep coarse.
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validateEvent(event) {
    const errors = [];
    if (!event || typeof event !== 'object') return { ok: false, errors: ['not an object'] };

    const keys = Object.keys(event);
    for (const key of keys) if (!EVENT_FIELDS.includes(key)) errors.push(`unknown field ${key}`);
    for (const key of EVENT_FIELDS) if (!keys.includes(key)) errors.push(`missing field ${key}`);

    if (event.schemaVersion !== HISTORY_SCHEMA_VERSION) errors.push('schemaVersion');
    if (!EVENT_TYPES.includes(event.type)) errors.push(`type ${event.type}`);
    if (!ORIGINS.includes(event.origin)) errors.push('origin');
    if (typeof event.localDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(event.localDate)) errors.push('localDate');

    for (const block of REQUIRED_BLOCKS[event.type] || []) {
        if (!event[block]) errors.push(`${event.type} requires ${block}`);
    }

    const look = event.look;
    if (look) {
        if (!Array.isArray(look.itemIds) || look.itemIds.length === 0) errors.push('look.itemIds empty');
        else if (look.itemIds.length > MAX_LOOK_ITEMS) errors.push('look.itemIds too long');
        if (!LOOK_SOURCES.includes(look.source)) errors.push('look.source');
        if (!look.lookId) errors.push('look.lookId');
    }
    if (event.snapshot && (!Array.isArray(event.snapshot.items) || event.snapshot.items.length > MAX_SNAPSHOT_ITEMS)) {
        errors.push('snapshot.items');
    }
    if (event.item && !event.item.snapshot?.id) errors.push('item.snapshot.id');
    if (event.type === 'look_feedback' && !FEEDBACK_VALUES.includes(event.feedback?.value)) errors.push('feedback.value');
    if (event.type === 'look_feedback' && event.feedback?.scope === 'look' && !look) errors.push('look feedback requires look');
    if (event.type === 'look_feedback' && event.feedback?.scope === 'item' && !event.feedback?.itemId) errors.push('item feedback requires itemId');

    return { ok: errors.length === 0, errors };
}

// ── Read-time derivations ──────────────────────────────────────────────────

/** Calendar date parts without timezone drift. */
function parseLocalDate(localDate) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(localDate));
    if (!match) return null;
    return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

/** cold < 18, mild 18-26, hot > 26 — derived, so the thresholds can change. */
export function temperatureBandOf(tempC) {
    if (typeof tempC !== 'number' || !Number.isFinite(tempC)) return null;
    if (tempC < 18) return 'cold';
    if (tempC > 26) return 'hot';
    return 'mild';
}

/** Meteorological season from month and hemisphere. */
export function seasonOf(localDate, hemisphere) {
    const date = parseLocalDate(localDate);
    if (!date || !['N', 'S'].includes(hemisphere)) return null;
    const month = date.getUTCMonth(); // 0-11
    const north = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'][month];
    if (hemisphere === 'N') return north;
    return { winter: 'summer', summer: 'winter', spring: 'autumn', autumn: 'spring' }[north];
}

/** Everything derivable about the day, computed on read. */
export function deriveDayContext(event) {
    const date = parseLocalDate(event?.localDate);
    const weekday = date ? date.getUTCDay() : null; // 0 = Sunday
    return {
        weekday,
        weekend: weekday === null ? null : weekday === 0 || weekday === 6,
        tempBand: temperatureBandOf(event?.context?.tempC),
        season: seasonOf(event?.localDate, event?.context?.hemisphere),
    };
}

/**
 * Per-item signals an event contributes. Each type maps to exactly one
 * counter; a suggestion is never counted as a choice, nor a choice as a wear.
 */
export function itemSignalsOf(event) {
    const ids = event?.look?.itemIds || [];
    switch (event?.type) {
        case 'suggestion_shown': return ids.map((id) => ({ itemId: id, signal: 'suggested' }));
        case 'suggestion_swapped': return ids.map((id) => ({ itemId: id, signal: 'swappedAway' }));
        case 'tryon_opened': return ids.map((id) => ({ itemId: id, signal: 'openedInTryOn' }));
        case 'tryon_generated': return ids.map((id) => ({ itemId: id, signal: 'generated' }));
        case 'outfit_saved': return ids.map((id) => ({ itemId: id, signal: 'savedOutfit' }));
        case 'gallery_saved': return ids.map((id) => ({ itemId: id, signal: 'savedGallery' }));
        case 'worn_confirmed': return ids.map((id) => ({ itemId: id, signal: 'worn' }));
        case 'look_feedback': {
            const signal = event.feedback?.value === 'like' ? 'liked' : event.feedback?.value === 'dislike' ? 'disliked' : null;
            if (!signal) return [];
            if (event.feedback.scope === 'item') return event.feedback.itemId ? [{ itemId: event.feedback.itemId, signal }] : [];
            return ids.map((id) => ({ itemId: id, signal }));
        }
        default: return [];
    }
}

export const ITEM_SIGNALS = Object.freeze([
    'suggested', 'swappedAway', 'openedInTryOn', 'generated',
    'savedOutfit', 'savedGallery', 'worn', 'liked', 'disliked',
]);

function emptyStats(itemId) {
    const counts = {};
    const last = {};
    for (const signal of ITEM_SIGNALS) {
        counts[signal] = 0;
        last[signal] = null;
    }
    return { itemId, counts, last, addedAt: null, removedAt: null, removed: false };
}

/**
 * Per-item stats derived from events (the replacement for a written itemStats
 * collection). `last` holds the latest localDate per signal.
 *
 * @param {Array} events
 * @param {{ from?: string, to?: string }} [range] - inclusive localDate bounds
 * @returns {Map<string, Object>}
 */
export function deriveItemStats(events, { from = null, to = null } = {}) {
    const stats = new Map();
    const get = (id) => {
        if (!stats.has(id)) stats.set(id, emptyStats(id));
        return stats.get(id);
    };
    const inRange = (date) => (!from || date >= from) && (!to || date <= to);

    for (const event of Array.isArray(events) ? events : []) {
        if (!event || !inRange(event.localDate)) continue;

        if (event.type === 'item_added' || event.type === 'item_removed') {
            const id = event.item?.snapshot?.id;
            if (!id) continue;
            const entry = get(id);
            if (event.type === 'item_added') {
                entry.addedAt = event.item.addedAt || event.clientAt || null;
            } else {
                entry.removed = true;
                entry.removedAt = event.clientAt || event.localDate;
                if (!entry.addedAt && event.item.addedAt) entry.addedAt = event.item.addedAt;
            }
            continue;
        }

        for (const { itemId, signal } of itemSignalsOf(event)) {
            const entry = get(itemId);
            entry.counts[signal] += 1;
            if (!entry.last[signal] || event.localDate > entry.last[signal]) entry.last[signal] = event.localDate;
        }
    }
    return stats;
}

/**
 * How often two pieces appear together, per event of the given types. Default
 * types are the ones the person chose (intent and above), not mere exposure.
 * @returns {Map<string, number>} key "idA|idB" (ids sorted)
 */
export function deriveCooccurrence(events, { types = ['tryon_generated', 'outfit_saved', 'gallery_saved', 'worn_confirmed'] } = {}) {
    const pairs = new Map();
    for (const event of Array.isArray(events) ? events : []) {
        if (!event || !types.includes(event.type)) continue;
        const ids = [...(event.look?.itemIds || [])].sort();
        for (let i = 0; i < ids.length; i++) {
            for (let j = i + 1; j < ids.length; j++) {
                const key = `${ids[i]}|${ids[j]}`;
                pairs.set(key, (pairs.get(key) || 0) + 1);
            }
        }
    }
    return pairs;
}
