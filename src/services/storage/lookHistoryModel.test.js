import { describe, it, expect } from 'vitest';
import {
    EMITTED_TYPES,
    EVENT_FIELDS,
    EVENT_TYPES,
    MAX_LOOK_ITEMS,
    OOTD_ALGORITHM_VERSION,
    RESERVED_TYPES,
    addedAtFromId,
    buildAlgorithm,
    buildContext,
    buildEvent,
    buildFeedbackBlock,
    buildItemBlock,
    buildLook,
    buildSwapBlock,
    buildWardrobeSnapshot,
    buildWornBlock,
    changedTrackedFields,
    computeLookId,
    computeProfileVersion,
    confidenceOf,
    deriveCooccurrence,
    deriveDayContext,
    deriveItemStats,
    isDemoItem,
    itemSignalsOf,
    lifecycleSnapshot,
    localDateOf,
    normalizeItemIds,
    profileFields,
    seasonOf,
    suggestionEventId,
    temperatureBandOf,
    validateEvent,
    wardrobeSnapshotEventId,
    wardrobeSummary,
} from './lookHistoryModel';

const shirt = {
    id: '1735000000001', name: 'Camisa branca', description: 'presente da Ana', category: 'tops',
    type: 'shirt', colors: ['Branco'], styles: ['Casual'], brand: 'Fleek', taxonomyVersion: 1,
    image: 'data:image/jpeg;base64,AAAA', thumbnail: 'https://x/thumb.webp',
};
const jeans = { id: '1735000000002', name: 'Jeans', category: 'bottoms', type: 'jeans', colors: ['Azul'], styles: ['Casual'] };
const shoes = { id: '1735000000003', name: 'Tênis', category: 'shoes', type: 'sneakers', colors: ['Branco'], styles: ['Esportivo'] };
const sample = { id: 'sample-white-tee', name: 'Camiseta', category: 'tops', demo: true };

const NOW = new Date(2026, 11, 19, 9, 30); // local time

describe('ids and hashes', () => {
    it('normalizes item ids: dedupe, order kept, invalid dropped, capped at 12', () => {
        expect(normalizeItemIds(['b', 'a', 'b', '', null, 'x/y', 7])).toEqual(['b', 'a', '7']);
        const many = Array.from({ length: 20 }, (_, i) => `id${i}`);
        expect(normalizeItemIds(many)).toHaveLength(MAX_LOOK_ITEMS);
    });

    it('gives the same lookId whatever the order of the pieces', () => {
        expect(computeLookId(['a', 'b', 'c'])).toBe(computeLookId(['c', 'a', 'b']));
        expect(computeLookId(['a', 'b'])).not.toBe(computeLookId(['a', 'c']));
        expect(computeLookId([])).toBeNull();
        expect(computeLookId(['a'])).toMatch(/^lk_[0-9a-f]{14}$/);
    });

    it('derives the suggestion id deterministically from day, look, version and swap', () => {
        const lookId = computeLookId(['a', 'b']);
        const base = { localDate: '2026-12-19', lookId };
        expect(suggestionEventId(base)).toBe(suggestionEventId({ ...base }));
        expect(suggestionEventId(base)).toMatch(/^sug_2026-12-19_[0-9a-f]{14}$/);
        expect(suggestionEventId(base)).not.toBe(suggestionEventId({ ...base, swapIndex: 1 }));
        expect(suggestionEventId(base)).not.toBe(suggestionEventId({ ...base, algorithmVersion: OOTD_ALGORITHM_VERSION + 1 }));
        expect(suggestionEventId(base)).not.toBe(suggestionEventId({ ...base, localDate: '2026-12-20' }));
    });

    it('names one wardrobe snapshot per calendar month', () => {
        expect(wardrobeSnapshotEventId('2026-12-19')).toBe('snap_2026-12');
        expect(wardrobeSnapshotEventId('2026-12-01')).toBe(wardrobeSnapshotEventId('2026-12-31'));
    });

    it('uses the local date, not UTC', () => {
        // 23:30 local on Dec 19 is Dec 20 in UTC for negative offsets; the
        // local calendar date is what the user lived.
        expect(localDateOf(new Date(2026, 11, 19, 23, 30))).toBe('2026-12-19');
    });

    it('reads a catalogue date from Date.now() ids only', () => {
        expect(addedAtFromId('1735000000001')).toBe(new Date(1735000000001).toISOString());
        expect(addedAtFromId('sample-white-tee')).toBeNull();
        expect(addedAtFromId('123')).toBeNull();
        expect(addedAtFromId('9999999999999')).toBeNull();
    });
});

describe('demo items and wardrobe summary', () => {
    it('recognizes sample pieces by flag or id', () => {
        expect(isDemoItem(sample)).toBe(true);
        expect(isDemoItem({ id: 'sample-x' })).toBe(true);
        expect(isDemoItem(shirt)).toBe(false);
    });

    it('counts only real pieces, by category', () => {
        expect(wardrobeSummary([shirt, jeans, shoes, sample])).toEqual({
            size: 3, byCategory: { tops: 1, bottoms: 1, shoes: 1 },
        });
    });
});

describe('buildLook', () => {
    it('keeps a minimal snapshot per piece: no name, description, image or brand', () => {
        const look = buildLook({ items: [shirt, jeans], source: 'daily' });
        expect(look.itemIds).toEqual([shirt.id, jeans.id]);
        expect(look.items[0]).toEqual({ id: shirt.id, category: 'tops', type: 'shirt', colors: ['Branco'], styles: ['Casual'] });
        const json = JSON.stringify(look);
        for (const leaked of ['Camisa branca', 'presente', 'base64', 'thumb', 'Fleek']) expect(json).not.toContain(leaked);
        expect(look.lookId).toBe(computeLookId([shirt.id, jeans.id]));
        expect(look.diff).toBeNull();
        expect(look.swapIndex).toBe(0);
    });

    it('skips any look with a sample piece, and an empty one', () => {
        expect(buildLook({ items: [shirt, sample], source: 'daily' })).toBeNull();
        expect(buildLook({ items: [], source: 'daily' })).toBeNull();
        expect(buildLook({ source: 'daily' })).toBeNull();
    });

    it('diffs the final look against the requested ids', () => {
        const look = buildLook({ items: [shirt, shoes], source: 'daily', baseItemIds: [shirt.id, jeans.id] });
        expect(look.diff).toEqual({ addedItemIds: [shoes.id], removedItemIds: [jeans.id] });
        const same = buildLook({ items: [shirt], source: 'daily', baseItemIds: [shirt.id] });
        expect(same.diff).toEqual({ addedItemIds: [], removedItemIds: [] });
    });

    it('falls back to manual for an unknown source and validates outcome and refs', () => {
        const look = buildLook({ items: [shirt], source: 'hacker', outcome: 'weird', refs: { outfitId: 'o1', evil: 'x' } });
        expect(look.source).toBe('manual');
        expect(look.outcome).toBeNull();
        expect(look.refs).toEqual({ outfitId: 'o1', galleryId: null });
        expect(buildLook({ items: [shirt], source: 'daily', outcome: 'limit' }).outcome).toBe('limit');
    });

    it('caps tags', () => {
        const look = buildLook({ items: [{ id: 'z', colors: ['a', 'b', 'c', 'd', 'e', 'f', 'a'], styles: 'nope' }], source: 'manual' });
        expect(look.items[0].colors).toEqual(['a', 'b', 'c', 'd', 'e']);
        expect(look.items[0].styles).toEqual([]);
    });
});

describe('buildContext (strict whitelist)', () => {
    const weather = { status: 'ready', tempC: 21.4, condition: 'rain', cold: false, hemisphere: 'S', lat: -23.5, lon: -46.6, city: 'São Paulo' };
    const dailyContext = {
        status: 'ready', connected: true, occasion: 'trabalho', formality: 4,
        headline: 'Reunião com o cliente Acme às 10h', events: ['Reunião com cliente Acme', 'Médico'], cached: true,
    };

    it('keeps only temperature, condition, hemisphere and the coarse calendar fields', () => {
        const context = buildContext({ weather, dailyContext });
        expect(context).toEqual({
            tempC: 21, weatherCondition: 'rain', hemisphere: 'S',
            calendar: { connected: true, hasEvents: true, occasion: 'trabalho', formality: 4 },
        });
        const json = JSON.stringify(context);
        for (const leaked of ['Acme', 'Médico', 'Reunião', 'São Paulo', '-23', '-46']) expect(json).not.toContain(leaked);
    });

    it('tells "no events" apart from a calendar classification', () => {
        const context = buildContext({ dailyContext: { connected: true, occasion: 'casual', formality: 2, events: [] } });
        expect(context.calendar.hasEvents).toBe(false);
    });

    it('is all null when nothing is known, and ignores calendar fields when disconnected', () => {
        expect(buildContext({})).toEqual({
            tempC: null, weatherCondition: null, hemisphere: null,
            calendar: { connected: false, hasEvents: null, occasion: null, formality: null },
        });
        const disconnected = buildContext({ weather: { status: 'loading' }, dailyContext: { connected: false, occasion: 'festa', formality: 5 } });
        expect(disconnected.calendar).toEqual({ connected: false, hasEvents: null, occasion: null, formality: null });
        expect(disconnected.tempC).toBeNull();
    });

    it('drops out-of-vocabulary values', () => {
        const context = buildContext({
            weather: { status: 'ready', tempC: 'hot', condition: 'volcano', hemisphere: 'E' },
            dailyContext: { connected: true, formality: 9 },
        });
        expect(context.tempC).toBeNull();
        expect(context.weatherCondition).toBeNull();
        expect(context.hemisphere).toBeNull();
        expect(context.calendar.formality).toBeNull();
    });
});

describe('profile', () => {
    const profile = {
        stylePreference: 'menswear', styleArchetypes: ['classic', 'streetwear'], favoriteColors: ['Azul'],
        dislikes: ['estampas'], occasions: ['trabalho'], bodyType: 'Atlético', name: 'Fulano', modelPhotoUrl: 'https://x',
    };

    it('keeps only taste fields, never body type, name or photo', () => {
        const fields = profileFields(profile);
        expect(Object.keys(fields).sort()).toEqual(['dislikes', 'favoriteColors', 'occasions', 'styleArchetypes', 'stylePreference']);
        expect(JSON.stringify(fields)).not.toMatch(/Atlético|Fulano|https/);
    });

    it('versions the profile independently of order and of irrelevant fields', () => {
        const v = computeProfileVersion(profile);
        expect(v).toMatch(/^[0-9a-f]{12}$/);
        expect(computeProfileVersion({ ...profile, styleArchetypes: ['streetwear', 'classic'], bodyType: 'Magro' })).toBe(v);
        expect(computeProfileVersion({ ...profile, favoriteColors: ['Preto'] })).not.toBe(v);
        expect(computeProfileVersion(null)).toBeNull();
    });
});

describe('item lifecycle blocks', () => {
    it('snapshots the piece without description or image', () => {
        const snap = lifecycleSnapshot(shirt);
        expect(snap).toEqual({
            id: shirt.id, category: 'tops', type: 'shirt', colors: ['Branco'], styles: ['Casual'],
            name: 'Camisa branca', brand: 'Fleek', taxonomyVersion: 1,
        });
    });

    it('detects only tracked attribute changes', () => {
        expect(changedTrackedFields(shirt, { ...shirt, name: 'Outra', image: 'x' })).toEqual([]);
        expect(changedTrackedFields(shirt, { ...shirt, colors: ['Azul'], brand: '' })).toEqual(['colors', 'brand']);
    });

    it('builds the item block with a null reason reserved for sold/donated/discarded', () => {
        const block = buildItemBlock(shirt, { changedFields: ['colors', 'bogus'] });
        expect(block.reason).toBeNull();
        expect(block.changedFields).toEqual(['colors']);
    });

    it('snapshots the real wardrobe with estimated catalogue dates', () => {
        const snap = buildWardrobeSnapshot([shirt, sample, jeans]);
        expect(snap.items.map((i) => i.id)).toEqual([shirt.id, jeans.id]);
        expect(snap.items[0].addedAt).toBe(addedAtFromId(shirt.id));
        expect(snap.items[0].brand).toBe('Fleek');
        expect(snap.items[0]).not.toHaveProperty('name');
    });
});

/** A valid event of each type, built only with the public builders. */
function sampleEvent(type) {
    const look = buildLook({ items: [shirt, jeans, shoes], source: 'daily' });
    const parts = {
        now: NOW,
        app: { build: 'abc', experience: 'legacy', surface: 'dashboard' },
        suggestion_shown: { look, context: buildContext({}), algorithm: buildAlgorithm({ seed: '2026-12-19' }), wardrobe: wardrobeSummary([shirt]) },
        suggestion_swapped: { look, swap: buildSwapBlock() },
        tryon_opened: { look },
        tryon_generated: { look: buildLook({ items: [shirt], source: 'manual', outcome: 'ok' }) },
        outfit_saved: { look },
        gallery_saved: { look },
        worn_confirmed: { look: buildLook({ items: [shirt], source: 'daily' }), worn: buildWornBlock({ coverage: 'partial', plannedLookId: look.lookId }) },
        look_feedback: { look, feedback: buildFeedbackBlock({ value: 'dislike' }) },
        item_added: { item: buildItemBlock(shirt, { addedAt: NOW.toISOString(), addedAtSource: 'event' }) },
        item_updated: { item: buildItemBlock(shirt, { changedFields: ['colors'] }) },
        item_removed: { item: buildItemBlock(shirt) },
        profile_snapshot: { profile: profileFields({ favoriteColors: ['Azul'] }) },
        wardrobe_snapshot: { snapshot: buildWardrobeSnapshot([shirt]) },
    }[type];
    return buildEvent(type, { now: NOW, app: { surface: 'dashboard' }, ...parts });
}

describe('buildEvent and validateEvent', () => {
    it('declares the reserved types apart from the emitted ones', () => {
        expect(RESERVED_TYPES).toEqual(['suggestion_swapped', 'worn_confirmed', 'look_feedback']);
        expect(EVENT_TYPES).toHaveLength(EMITTED_TYPES.length + RESERVED_TYPES.length);
    });

    it.each(EVENT_TYPES)('builds a valid %s event with every field present', (type) => {
        const event = sampleEvent(type);
        expect(Object.keys(event).sort()).toEqual([...EVENT_FIELDS].sort());
        expect(validateEvent(event)).toEqual({ ok: true, errors: [] });
        expect(event.schemaVersion).toBe(1);
        expect(event.localDate).toBe('2026-12-19');
        expect(event.localHour).toBe(9);
        expect(event.origin).toBe('live');
    });

    it.each(EVENT_TYPES)('rejects a %s event missing its required block', (type) => {
        const event = sampleEvent(type);
        const required = {
            suggestion_shown: 'look', suggestion_swapped: 'swap', tryon_opened: 'look', tryon_generated: 'look',
            outfit_saved: 'look', gallery_saved: 'look', worn_confirmed: 'worn', look_feedback: 'feedback',
            item_added: 'item', item_updated: 'item', item_removed: 'item', profile_snapshot: 'profile',
            wardrobe_snapshot: 'snapshot',
        }[type];
        expect(validateEvent({ ...event, [required]: null }).ok).toBe(false);
    });

    it('rejects unknown types and fields, wrong schema and oversized looks', () => {
        const event = sampleEvent('tryon_opened');
        expect(validateEvent({ ...event, type: 'clicked_ad' }).ok).toBe(false);
        expect(validateEvent({ ...event, gps: '-23,-46' }).ok).toBe(false);
        expect(validateEvent({ ...event, schemaVersion: 2 }).ok).toBe(false);
        const { timezone, ...missing } = event;
        expect(timezone).toBeDefined();
        expect(validateEvent(missing).ok).toBe(false);
        const big = { ...event, look: { ...event.look, itemIds: Array.from({ length: 13 }, (_, i) => `i${i}`) } };
        expect(validateEvent(big).ok).toBe(false);
        expect(validateEvent(null).ok).toBe(false);
    });

    it('validates feedback scope', () => {
        const item = buildEvent('look_feedback', { now: NOW, feedback: buildFeedbackBlock({ value: 'like', scope: 'item', itemId: shirt.id }) });
        expect(validateEvent(item).ok).toBe(true);
        const noItem = buildEvent('look_feedback', { now: NOW, feedback: buildFeedbackBlock({ value: 'like', scope: 'item' }) });
        expect(validateEvent(noItem).ok).toBe(false);
        const noValue = buildEvent('look_feedback', { now: NOW, look: sampleEvent('outfit_saved').look, feedback: buildFeedbackBlock({ value: 'meh' }) });
        expect(validateEvent(noValue).ok).toBe(false);
    });

    it('keeps worn_confirmed usable for a past day and a partial wear', () => {
        const event = buildEvent('worn_confirmed', {
            now: NOW, localDate: '2026-12-15',
            look: buildLook({ items: [shirt], source: 'daily' }),
            worn: buildWornBlock({ coverage: 'partial' }),
        });
        expect(event.localDate).toBe('2026-12-15');
        expect(event.worn).toEqual({ coverage: 'partial', plannedLookId: null });
        expect(validateEvent(event).ok).toBe(true);
    });
});

describe('confidence', () => {
    it('never ranks a suggestion or a choice as a wear', () => {
        expect(confidenceOf('suggestion_shown')).toBe('exposure');
        expect(confidenceOf('suggestion_swapped')).toBe('exposure');
        expect(confidenceOf('tryon_generated')).toBe('intent');
        expect(confidenceOf('outfit_saved')).toBe('endorsement');
        expect(confidenceOf('look_feedback')).toBe('endorsement');
        expect(confidenceOf('worn_confirmed')).toBe('confirmed');
        expect(confidenceOf('item_added')).toBeNull();
    });
});

describe('read-time derivations', () => {
    const ids = [shirt.id, jeans.id, shoes.id];

    it.each([
        ['suggestion_shown', 'suggested'],
        ['suggestion_swapped', 'swappedAway'],
        ['tryon_opened', 'openedInTryOn'],
        ['outfit_saved', 'savedOutfit'],
        ['gallery_saved', 'savedGallery'],
    ])('maps %s to the %s signal for every piece of the look', (type, signal) => {
        expect(itemSignalsOf(sampleEvent(type))).toEqual(ids.map((itemId) => ({ itemId, signal })));
    });

    it('maps tryon_generated and worn_confirmed to the pieces of that look only', () => {
        expect(itemSignalsOf(sampleEvent('tryon_generated'))).toEqual([{ itemId: shirt.id, signal: 'generated' }]);
        expect(itemSignalsOf(sampleEvent('worn_confirmed'))).toEqual([{ itemId: shirt.id, signal: 'worn' }]);
    });

    it('maps look_feedback by scope and value', () => {
        expect(itemSignalsOf(sampleEvent('look_feedback'))).toEqual(ids.map((itemId) => ({ itemId, signal: 'disliked' })));
        const itemLike = buildEvent('look_feedback', { now: NOW, feedback: buildFeedbackBlock({ value: 'like', scope: 'item', itemId: 'p' }) });
        expect(itemSignalsOf(itemLike)).toEqual([{ itemId: 'p', signal: 'liked' }]);
    });

    it.each(['item_added', 'item_updated', 'item_removed', 'profile_snapshot', 'wardrobe_snapshot'])(
        'gives no taste signal for %s', (type) => {
            expect(itemSignalsOf(sampleEvent(type))).toEqual([]);
        },
    );

    it('derives item stats with counts, last dates and lifecycle', () => {
        const day = (type, localDate) => ({ ...sampleEvent(type), localDate });
        const events = [
            sampleEvent('item_added'),
            day('suggestion_shown', '2026-12-10'),
            day('suggestion_shown', '2026-12-12'),
            day('suggestion_swapped', '2026-12-12'),
            day('tryon_generated', '2026-12-12'),
            day('worn_confirmed', '2026-12-13'),
            day('item_removed', '2026-12-18'),
        ];
        const stats = deriveItemStats(events);
        const s = stats.get(shirt.id);
        expect(s.counts).toMatchObject({ suggested: 2, swappedAway: 1, generated: 1, worn: 1, savedOutfit: 0 });
        expect(s.last.suggested).toBe('2026-12-12');
        expect(s.last.worn).toBe('2026-12-13');
        expect(s.addedAt).toBe(NOW.toISOString());
        expect(s.removed).toBe(true);
        expect(stats.get(jeans.id).counts.worn).toBe(0);

        const ranged = deriveItemStats(events, { from: '2026-12-11', to: '2026-12-12' });
        expect(ranged.get(shirt.id).counts.suggested).toBe(1);
    });

    it('counts co-occurrence only for chosen looks by default', () => {
        const pairs = deriveCooccurrence([sampleEvent('suggestion_shown'), sampleEvent('outfit_saved'), sampleEvent('gallery_saved')]);
        const key = [shirt.id, jeans.id].sort().join('|');
        expect(pairs.get(key)).toBe(2);
        expect(pairs.size).toBe(3);
    });

    it('derives the day context on read', () => {
        expect(temperatureBandOf(17)).toBe('cold');
        expect(temperatureBandOf(18)).toBe('mild');
        expect(temperatureBandOf(26)).toBe('mild');
        expect(temperatureBandOf(27)).toBe('hot');
        expect(temperatureBandOf(null)).toBeNull();
        expect(seasonOf('2026-12-19', 'S')).toBe('summer');
        expect(seasonOf('2026-12-19', 'N')).toBe('winter');
        expect(seasonOf('2026-04-01', 'S')).toBe('autumn');
        expect(seasonOf('2026-12-19', null)).toBeNull();
        const event = { localDate: '2026-12-19', context: { tempC: 30, hemisphere: 'S' } }; // a Saturday
        expect(deriveDayContext(event)).toEqual({ weekday: 6, weekend: true, tempBand: 'hot', season: 'summer' });
    });
});
