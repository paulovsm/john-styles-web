import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
    auth: { currentUser: null },
    setDoc: vi.fn(),
    getDocs: vi.fn(),
}));

vi.mock('../auth/firebaseConfig', () => ({ db: {}, auth: h.auth }));
vi.mock('firebase/firestore', () => ({
    doc: (_db, ...path) => ({ path: path.join('/') }),
    collection: (_db, ...path) => ({ path: path.join('/') }),
    setDoc: (...args) => h.setDoc(...args),
    getDocs: (...args) => h.getDocs(...args),
    query: (ref, ...constraints) => ({ ref, constraints }),
    orderBy: (field, dir) => ({ orderBy: field, dir }),
    where: (field, op, value) => ({ where: field, op, value }),
    limit: (n) => ({ limit: n }),
    serverTimestamp: () => 'SERVER_TS',
    Timestamp: { fromDate: (d) => ({ ts: d.toISOString() }) },
}));

import {
    __resetLookHistoryForTests,
    describeSuggestion,
    getHistoryEvents,
    recordItemAdded,
    recordItemRemoved,
    recordItemUpdated,
    recordSuggestionShown,
    recordTryOnEvent,
    recordWardrobeSnapshot,
    syncProfile,
    writeEvent,
} from './lookHistoryService';
import { OOTD_ALGORITHM_VERSION, buildEvent, computeProfileVersion } from './lookHistoryModel';

const shirt = { id: '1735000000001', name: 'Camisa', category: 'tops', colors: ['Branco'], styles: ['Casual'] };
const jeans = { id: '1735000000002', name: 'Jeans', category: 'bottoms', colors: ['Azul'], styles: ['Casual'] };
const sample = { id: 'sample-white-tee', category: 'tops', demo: true };
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const written = () => h.setDoc.mock.calls.map(([ref, data]) => ({ path: ref.path, data }));

beforeEach(() => {
    vi.clearAllMocks();
    __resetLookHistoryForTests();
    localStorage.clear();
    h.auth.currentUser = { uid: 'u1' };
    h.setDoc.mockResolvedValue(undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('without authentication', () => {
    it('records nothing and never touches Firestore', async () => {
        h.auth.currentUser = null;
        expect(recordSuggestionShown({ outfit: [shirt, jeans], allItems: [shirt, jeans] })).toBeNull();
        expect(recordTryOnEvent('tryon_opened', { items: [shirt], source: 'daily' })).toBeNull();
        expect(recordItemAdded(shirt)).toBeNull();
        expect(recordItemRemoved(shirt)).toBeNull();
        expect(recordItemUpdated(shirt, { ...shirt, colors: ['Azul'] })).toBeNull();
        expect(recordWardrobeSnapshot([shirt])).toBeNull();
        syncProfile({ onboardingCompleted: true, favoriteColors: ['Azul'] });
        expect(await writeEvent('x', buildEvent('item_added', {}))).toBe(false);
        expect(await getHistoryEvents()).toEqual([]);
        await flush();
        expect(h.setDoc).not.toHaveBeenCalled();
        expect(h.getDocs).not.toHaveBeenCalled();
    });
});

describe('write errors never propagate', () => {
    it('resolves false when Firestore rejects', async () => {
        h.setDoc.mockRejectedValue(Object.assign(new Error('offline'), { code: 'unavailable' }));
        const event = buildEvent('tryon_opened', {});
        const result = writeEvent('ev_1', { ...event, look: { lookId: 'lk', itemIds: ['a'], source: 'daily' } });
        await expect(result).resolves.toBe(false);
    });

    it('emitters return synchronously and swallow failures', async () => {
        h.setDoc.mockRejectedValue(new Error('boom'));
        expect(() => recordTryOnEvent('tryon_generated', { items: [shirt], source: 'manual', outcome: 'ok' })).not.toThrow();
        expect(() => recordItemAdded(shirt)).not.toThrow();
        await flush();
    });

    it('does not throw on malformed input', () => {
        expect(() => recordTryOnEvent('tryon_opened', { items: 'nope', source: 'daily' })).not.toThrow();
        expect(() => recordItemUpdated(null, null)).not.toThrow();
        expect(() => recordSuggestionShown({})).not.toThrow();
        expect(() => syncProfile(undefined)).not.toThrow();
    });

    it('skips an invalid event instead of writing it', async () => {
        expect(await writeEvent('bad', { type: 'tryon_opened' })).toBe(false);
        expect(h.setDoc).not.toHaveBeenCalled();
    });
});

describe('suggestion_shown', () => {
    const weather = { status: 'ready', tempC: 20, condition: 'clear', hemisphere: 'S' };
    const dailyContext = { status: 'ready', connected: true, occasion: 'trabalho', formality: 3, headline: 'Reunião X', events: ['Reunião X'] };

    it('writes once under the deterministic id, with server time and whitelisted context', async () => {
        const id = recordSuggestionShown({ outfit: [shirt, jeans], allItems: [shirt, jeans, sample], weather, dailyContext, seed: '2026-12-19' });
        expect(id).toBe(describeSuggestion({ outfit: [shirt, jeans] }).eventId);
        recordSuggestionShown({ outfit: [jeans, shirt], allItems: [shirt, jeans], weather, dailyContext, seed: '2026-12-19' });
        await flush();

        expect(h.setDoc).toHaveBeenCalledTimes(1);
        const [{ path, data }] = written();
        expect(path).toBe(`users/u1/historyEvents/${id}`);
        expect(data.createdAt).toBe('SERVER_TS');
        expect(data.type).toBe('suggestion_shown');
        expect(data.journeyId).toMatch(/^daily_\d{4}-\d{2}-\d{2}$/);
        expect(data.algorithm).toEqual({ name: 'ootd', version: OOTD_ALGORITHM_VERSION, seed: '2026-12-19', explain: null });
        expect(data.wardrobe).toEqual({ size: 2, byCategory: { tops: 1, bottoms: 1 } });
        expect(data.context.calendar).toEqual({ connected: true, hasEvents: true, occasion: 'trabalho', formality: 3 });
        expect(JSON.stringify(data)).not.toContain('Reunião');
        expect(data.app.surface).toBe('dashboard');
    });

    it('records nothing for an empty look or one with sample pieces', async () => {
        expect(recordSuggestionShown({ outfit: [], allItems: [] })).toBeNull();
        expect(recordSuggestionShown({ outfit: [shirt, sample], allItems: [shirt, sample] })).toBeNull();
        expect(describeSuggestion({ outfit: [sample] })).toBeNull();
        await flush();
        expect(h.setDoc).not.toHaveBeenCalled();
    });
});

describe('try-on events', () => {
    it('records the look with source, journey, parent and diff against the requested ids', async () => {
        const id = recordTryOnEvent('tryon_generated', {
            items: [shirt], source: 'daily', baseItemIds: [shirt.id, jeans.id], outcome: 'ok',
            journeyId: 'daily_2026-12-19', parentEventId: 'ev_opened',
        });
        await flush();
        expect(id).toMatch(/^ev_/);
        const [{ path, data }] = written();
        expect(path).toBe(`users/u1/historyEvents/${id}`);
        expect(data.look).toMatchObject({ source: 'daily', outcome: 'ok', diff: { addedItemIds: [], removedItemIds: [jeans.id] } });
        expect(data.journeyId).toBe('daily_2026-12-19');
        expect(data.parentEventId).toBe('ev_opened');
        expect(data.app.surface).toBe('tryon');
    });

    it('keeps refs to the saved outfit or gallery entry', async () => {
        recordTryOnEvent('gallery_saved', { items: [shirt], source: 'manual', refs: { galleryId: 'g1' } });
        await flush();
        expect(written()[0].data.look.refs).toEqual({ outfitId: null, galleryId: 'g1' });
    });
});

describe('wardrobe lifecycle', () => {
    it('records added, updated (tracked fields only) and removed pieces', async () => {
        recordItemAdded(shirt);
        expect(recordItemUpdated(shirt, { ...shirt, name: 'Novo nome' })).toBeNull();
        recordItemUpdated(shirt, { ...shirt, colors: ['Azul'] });
        recordItemRemoved(shirt);
        await flush();
        const types = written().map((w) => w.data.type);
        expect(types).toEqual(['item_added', 'item_updated', 'item_removed']);
        const [added, updated, removed] = written().map((w) => w.data);
        expect(added.item.addedAtSource).toBe('event');
        expect(updated.item.changedFields).toEqual(['colors']);
        expect(updated.item.snapshot.colors).toEqual(['Azul']);
        expect(removed.item).toMatchObject({ reason: null, addedAtSource: 'id_timestamp' });
    });

    it('ignores sample pieces', async () => {
        expect(recordItemAdded(sample)).toBeNull();
        expect(recordItemRemoved(sample)).toBeNull();
        expect(recordItemUpdated(sample, { ...sample, colors: ['x'] })).toBeNull();
        await flush();
        expect(h.setDoc).not.toHaveBeenCalled();
    });
});

describe('snapshots', () => {
    it('writes one wardrobe snapshot per month and remembers it across sessions', async () => {
        const now = new Date(2026, 11, 19);
        expect(recordWardrobeSnapshot([shirt, jeans, sample], { now })).toBe('snap_2026-12');
        await flush();
        expect(written()[0].data.snapshot.items.map((i) => i.id)).toEqual([shirt.id, jeans.id]);

        __resetLookHistoryForTests(); // a new page session
        recordWardrobeSnapshot([shirt], { now });
        await flush();
        expect(h.setDoc).toHaveBeenCalledTimes(1);
    });

    it('retries a snapshot that was rejected (rules not published yet)', async () => {
        h.setDoc.mockRejectedValueOnce(Object.assign(new Error('denied'), { code: 'permission-denied' }));
        const now = new Date(2026, 11, 19);
        recordWardrobeSnapshot([shirt], { now });
        await flush();
        __resetLookHistoryForTests();
        recordWardrobeSnapshot([shirt], { now });
        await flush();
        expect(h.setDoc).toHaveBeenCalledTimes(2);
    });

    it('skips an empty or sample-only wardrobe', () => {
        expect(recordWardrobeSnapshot([])).toBeNull();
        expect(recordWardrobeSnapshot([sample])).toBeNull();
    });

    it('records each profile version once and stamps it on later events', async () => {
        const profile = { onboardingCompleted: true, favoriteColors: ['Azul'], bodyType: 'Magro' };
        const version = computeProfileVersion(profile);
        expect(syncProfile(profile)).toBe(version);
        syncProfile({ ...profile });
        recordItemAdded(shirt);
        await flush();
        const [snap, added] = written();
        expect(snap.path).toBe(`users/u1/historyEvents/prof_${version}`);
        expect(snap.data.profile.favoriteColors).toEqual(['Azul']);
        expect(JSON.stringify(snap.data)).not.toContain('Magro');
        expect(added.data.profileVersion).toBe(version);
        expect(h.setDoc).toHaveBeenCalledTimes(2);
    });

    it('does not snapshot an unfinished onboarding', async () => {
        expect(syncProfile({ onboardingCompleted: false, favoriteColors: ['Azul'] })).toBeNull();
        await flush();
        expect(h.setDoc).not.toHaveBeenCalled();
    });
});

describe('getHistoryEvents', () => {
    it('reads oldest first on the single createdAt field', async () => {
        h.getDocs.mockResolvedValue([{ id: 'a', data: () => ({ type: 'item_added' }) }]);
        const since = new Date('2026-12-01T00:00:00Z');
        const events = await getHistoryEvents({ since, max: 50 });
        expect(events).toEqual([{ id: 'a', type: 'item_added' }]);
        const [q] = h.getDocs.mock.calls[0];
        expect(q.ref.path).toBe('users/u1/historyEvents');
        expect(q.constraints).toEqual([
            { where: 'createdAt', op: '>=', value: { ts: since.toISOString() } },
            { orderBy: 'createdAt', dir: 'asc' },
            { limit: 50 },
        ]);
    });

    it('returns null instead of throwing when the read fails', async () => {
        h.getDocs.mockRejectedValue(new Error('offline'));
        await expect(getHistoryEvents()).resolves.toBeNull();
    });
});
