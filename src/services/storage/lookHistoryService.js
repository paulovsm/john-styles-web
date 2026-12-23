/**
 * Look history: writing and reading users/{uid}/historyEvents.
 *
 * Every emitter here is fire-and-forget. It never throws, never awaits on the
 * caller's critical path, and does nothing for a signed-out user: recording
 * history must never break or slow down the experience. Builders and
 * derivations live in lookHistoryModel.js.
 *
 * Dedupe: deterministic ids (suggestion, snapshots) are written create-only,
 * so a second write of the same id is rejected by the rules; ids already
 * attempted in this page session are skipped before any network call.
 */
import { db, auth } from '../auth/firebaseConfig';
import {
    doc,
    setDoc,
    collection,
    getDocs,
    query,
    orderBy,
    where,
    limit as fsLimit,
    serverTimestamp,
    Timestamp,
} from 'firebase/firestore';
import { getCurrentExperience } from '../../experience/experience';
import {
    HISTORY_COLLECTION,
    buildAlgorithm,
    buildContext,
    buildEvent,
    buildItemBlock,
    buildLook,
    buildWardrobeSnapshot,
    changedTrackedFields,
    computeProfileVersion,
    dailyJourneyId,
    isDemoItem,
    localDateOf,
    newEventId,
    profileFields,
    profileSnapshotEventId,
    addedAtFromId,
    suggestionEventId,
    validateEvent,
    wardrobeSnapshotEventId,
    wardrobeSummary,
} from './lookHistoryModel';

const STORAGE_FLAG_PREFIX = 'js.history';

const state = {
    attempted: new Set(),
    profileVersion: null,
};

function currentUid() {
    return auth?.currentUser?.uid || null;
}

function appInfo(surface) {
    let experience = null;
    try {
        experience = getCurrentExperience().agentExperience || null;
    } catch {
        experience = null;
    }
    const sha = import.meta.env?.VITE_VERCEL_GIT_COMMIT_SHA;
    return { build: sha ? String(sha).slice(0, 12) : null, experience, surface };
}

function readFlag(key) {
    try { return globalThis.localStorage?.getItem(key) === '1'; } catch { return false; }
}

function writeFlag(key) {
    try { globalThis.localStorage?.setItem(key, '1'); } catch { /* best effort */ }
}

/** Test hook: forget the session's dedupe memory and profile. */
export function __resetLookHistoryForTests() {
    state.attempted.clear();
    state.profileVersion = null;
}

/**
 * Writes one event. Resolves true when written, false when skipped or failed;
 * never rejects.
 *
 * @param {string} eventId
 * @param {Object} event - from buildEvent()
 * @param {{ flagKey?: string }} [opts] - persist "already written" across sessions
 */
export async function writeEvent(eventId, event, { flagKey } = {}) {
    try {
        const uid = currentUid();
        if (!uid || !eventId || !event) return false;
        const key = `${uid}/${eventId}`;
        if (state.attempted.has(key)) return false;
        const fullFlag = flagKey ? `${STORAGE_FLAG_PREFIX}.${uid}.${flagKey}` : null;
        if (fullFlag && readFlag(fullFlag)) return false;

        const { ok, errors } = validateEvent(event);
        if (!ok) {
            console.warn('[history] invalid event skipped:', event.type, errors);
            return false;
        }

        state.attempted.add(key);
        await setDoc(doc(db, 'users', uid, HISTORY_COLLECTION, eventId), {
            ...event,
            createdAt: serverTimestamp(),
        });
        if (fullFlag) writeFlag(fullFlag);
        return true;
    } catch (error) {
        // permission-denied on a deterministic id usually means it already
        // exists (the dedupe working). It is NOT persisted as "done": until the
        // rules are published it is also what every write gets, and the
        // baseline snapshot must still be written once they are.
        if (error?.code !== 'permission-denied') {
            console.warn('[history] event not recorded:', error?.code || error?.message);
        }
        return false;
    }
}

/** Runs an emitter body without ever letting it throw at the caller. */
function safely(fn) {
    try {
        return fn();
    } catch (error) {
        console.warn('[history] emitter failed:', error?.message);
        return null;
    }
}

function baseParts(surface, extra = {}) {
    return { app: appInfo(surface), profileVersion: state.profileVersion, ...extra };
}

// ── Profile ────────────────────────────────────────────────────────────────

/**
 * Keeps the current profile version for every event and records a
 * profile_snapshot the first time each version is seen.
 */
export function syncProfile(profile) {
    return safely(() => {
        if (!profile || !profile.onboardingCompleted) {
            state.profileVersion = null;
            return null;
        }
        const version = computeProfileVersion(profile);
        state.profileVersion = version;
        if (!version || !currentUid()) return version;
        const eventId = profileSnapshotEventId(version);
        const event = buildEvent('profile_snapshot', baseParts('system', { profile: profileFields(profile) }));
        writeEvent(eventId, event, { flagKey: eventId });
        return version;
    });
}

// ── Daily suggestion ───────────────────────────────────────────────────────

/**
 * Ids of the daily suggestion currently on screen, computed synchronously so
 * the try-on navigation state can point back at it.
 * @returns {{ eventId: string, journeyId: string, localDate: string } | null}
 */
export function describeSuggestion({ outfit, swapIndex = 0, now = new Date() }) {
    return safely(() => {
        const look = buildLook({ items: outfit, source: 'daily', swapIndex });
        if (!look) return null;
        const localDate = localDateOf(now);
        return {
            eventId: suggestionEventId({ localDate, lookId: look.lookId, swapIndex }),
            journeyId: dailyJourneyId(localDate),
            localDate,
        };
    });
}

/**
 * suggestion_shown. Callers invoke it only once the context has settled and
 * the page is visible; the deterministic id dedupes everything else.
 */
export function recordSuggestionShown({ outfit, allItems, weather, dailyContext, seed, swapIndex = 0, now = new Date() }) {
    return safely(() => {
        if (!currentUid()) return null;
        const look = buildLook({ items: outfit, source: 'daily', swapIndex });
        if (!look) return null;
        const localDate = localDateOf(now);
        const eventId = suggestionEventId({ localDate, lookId: look.lookId, swapIndex });
        const event = buildEvent('suggestion_shown', baseParts('dashboard', {
            now,
            journeyId: dailyJourneyId(localDate),
            look,
            context: buildContext({ weather, dailyContext }),
            algorithm: buildAlgorithm({ seed }),
            wardrobe: wardrobeSummary(allItems),
        }));
        writeEvent(eventId, event);
        return eventId;
    });
}

// ── Try-on ─────────────────────────────────────────────────────────────────

/**
 * A look event from the try-on page (tryon_opened, tryon_generated,
 * outfit_saved, gallery_saved). Returns the event id, or null when skipped.
 */
export function recordTryOnEvent(type, { items, source, baseItemIds = null, outcome = null, refs = null, journeyId = null, parentEventId = null }) {
    return safely(() => {
        if (!currentUid()) return null;
        const look = buildLook({ items, source, baseItemIds, outcome, refs });
        if (!look) return null;
        const eventId = newEventId();
        const event = buildEvent(type, baseParts('tryon', { journeyId, parentEventId, look }));
        writeEvent(eventId, event);
        return eventId;
    });
}

// ── Wardrobe lifecycle ─────────────────────────────────────────────────────

export function recordItemAdded(item) {
    return safely(() => {
        if (!currentUid() || !item || isDemoItem(item)) return null;
        const now = new Date();
        const eventId = newEventId();
        const event = buildEvent('item_added', baseParts('wardrobe', {
            now,
            item: buildItemBlock(item, { addedAt: now.toISOString(), addedAtSource: 'event' }),
        }));
        writeEvent(eventId, event);
        return eventId;
    });
}

/** item_updated, only when a tracked attribute actually changed. */
export function recordItemUpdated(before, after) {
    return safely(() => {
        if (!currentUid() || !after || isDemoItem(after)) return null;
        const changedFields = changedTrackedFields(before, after);
        if (changedFields.length === 0) return null;
        const eventId = newEventId();
        const event = buildEvent('item_updated', baseParts('wardrobe', {
            item: buildItemBlock(after, { changedFields }),
        }));
        writeEvent(eventId, event);
        return eventId;
    });
}

export function recordItemRemoved(item) {
    return safely(() => {
        if (!currentUid() || !item || isDemoItem(item)) return null;
        const addedAt = addedAtFromId(item.id);
        const eventId = newEventId();
        const event = buildEvent('item_removed', baseParts('wardrobe', {
            item: buildItemBlock(item, { addedAt, addedAtSource: addedAt ? 'id_timestamp' : null }),
        }));
        writeEvent(eventId, event);
        return eventId;
    });
}

/**
 * Monthly wardrobe snapshot (the first one is the baseline). One per
 * calendar month, enforced by the deterministic id and a local flag.
 */
export function recordWardrobeSnapshot(items, { now = new Date() } = {}) {
    return safely(() => {
        if (!currentUid()) return null;
        const snapshot = buildWardrobeSnapshot(items);
        if (snapshot.items.length === 0) return null;
        const localDate = localDateOf(now);
        const eventId = wardrobeSnapshotEventId(localDate);
        const event = buildEvent('wardrobe_snapshot', baseParts('system', { now, snapshot }));
        writeEvent(eventId, event, { flagKey: eventId });
        return eventId;
    });
}

// ── Read ───────────────────────────────────────────────────────────────────

/**
 * Reads the user's events, oldest first. Single-field ordering on createdAt:
 * no composite index needed.
 * @param {{ since?: Date, max?: number }} [opts]
 * @returns {Promise<Array|null>} null when the read failed
 */
export async function getHistoryEvents({ since = null, max = 1000 } = {}) {
    try {
        const uid = currentUid();
        if (!uid) return [];
        const constraints = [];
        if (since instanceof Date) constraints.push(where('createdAt', '>=', Timestamp.fromDate(since)));
        constraints.push(orderBy('createdAt', 'asc'));
        if (max) constraints.push(fsLimit(max));
        const snap = await getDocs(query(collection(db, 'users', uid, HISTORY_COLLECTION), ...constraints));
        const events = [];
        snap.forEach((d) => events.push({ id: d.id, ...d.data() }));
        return events;
    } catch (error) {
        console.warn('[history] read failed:', error?.code || error?.message);
        return null;
    }
}
