import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
    location: { state: null },
    items: [],
    record: vi.fn(),
    generateImage: vi.fn(),
    saveOutfit: vi.fn(),
    saveGalleryItem: vi.fn(),
    outfits: [],
    // true: the service records nothing (signed out, rules not published...)
    unrecordable: false,
}));

vi.mock('react-router-dom', () => ({ useLocation: () => h.location }));
vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key, fallback) => (typeof fallback === 'string' ? fallback : key) }),
}));
vi.mock('../components/layout/MainLayout', () => ({ default: ({ children }) => <div>{children}</div> }));
vi.mock('../components/common/UsageCounter', () => ({ default: () => null }));
// No wardrobe filter here: the grid list and the full list are the same.
vi.mock('../contexts/WardrobeContext', () => ({ useWardrobeContext: () => ({ items: h.items, allItems: h.items }) }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'u1' } }) }));
vi.mock('../contexts/UserProfileContext', () => ({
    useUserProfileContext: () => ({ profile: { modelPhotoUrl: 'https://photo.test/me.jpg' }, updateProfile: vi.fn() }),
}));
vi.mock('../contexts/ToastContext', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }) }));
vi.mock('../experience/ExperienceContext', () => ({ useExperience: () => ({ isUniversal: false }) }));
vi.mock('../services/api/geminiService', () => ({ geminiService: { generateImage: (...a) => h.generateImage(...a) } }));
vi.mock('../services/storage/firestoreService', () => ({
    firestoreService: {
        getOutfits: () => Promise.resolve(h.outfits),
        saveOutfit: (...a) => h.saveOutfit(...a),
        saveGalleryItem: (...a) => h.saveGalleryItem(...a),
        uploadGalleryImage: () => Promise.resolve('https://storage.test/g.jpg'),
    },
}));
vi.mock('../utils/imageUtils', async () => {
    const actual = await vi.importActual('../utils/imageUtils');
    return { ...actual, toCompressedDataUrl: () => Promise.resolve('data:image/jpeg;base64,AA'), getWardrobeThumbnailUrl: () => '' };
});
vi.mock('../services/storage/lookHistoryService', () => ({
    recordTryOnEvent: (...a) => { h.record(...a); return h.unrecordable ? null : `ev_${h.record.mock.calls.length}`; },
}));

import TryOnPage from './TryOnPage';

const shirt = { id: 's1', name: 'Camisa', category: 'tops', type: 'shirt', image: 'x' };
const jeans = { id: 'j1', name: 'Jeans', category: 'bottoms', type: 'jeans', image: 'x' };
const chino = { id: 'c1', name: 'Chino', category: 'bottoms', type: 'chinos', image: 'x' };
const calls = (type) => h.record.mock.calls.filter(([t]) => t === type).map(([, p]) => p);

beforeEach(() => {
    vi.clearAllMocks();
    h.items = [shirt, jeans, chino];
    h.outfits = [];
    h.location = { state: null };
    h.unrecordable = false;
    h.generateImage.mockResolvedValue('data:image/png;base64,BB');
    h.saveOutfit.mockResolvedValue('o-new');
    h.saveGalleryItem.mockResolvedValue('g-new');
    globalThis.fetch = vi.fn().mockResolvedValue({ blob: () => Promise.resolve(new Blob(['x'])) });
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('TryOnPage look history (invisible)', () => {
    it('records the arrival from the daily look once, linked to the suggestion', async () => {
        h.location = {
            state: {
                preselect: ['s1', 'j1'],
                history: { source: 'daily', journeyId: 'daily_2026-12-19', parentEventId: 'sug_x' },
            },
        };
        const { rerender } = render(<TryOnPage />);
        rerender(<TryOnPage />);
        await waitFor(() => expect(calls('tryon_opened')).toHaveLength(1));
        expect(calls('tryon_opened')[0]).toMatchObject({
            items: [shirt, jeans], source: 'daily', journeyId: 'daily_2026-12-19', parentEventId: 'sug_x',
        });
    });

    it('records the arrival once under StrictMode (effects run twice on mount)', async () => {
        h.location = {
            state: {
                preselect: ['s1', 'j1'],
                history: { source: 'daily', journeyId: 'daily_2026-12-19', parentEventId: 'sug_x' },
            },
        };
        render(<React.StrictMode><TryOnPage /></React.StrictMode>);
        await waitFor(() => expect(calls('tryon_opened')).toHaveLength(1));
        // Let any second effect pass flush before asserting there is no duplicate.
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(calls('tryon_opened')).toHaveLength(1);
    });

    it('records the generated look with its diff against the requested ids and dedupes retries', async () => {
        const user = userEvent.setup();
        h.location = { state: { preselect: ['s1', 'j1'], history: { source: 'chat_john', journeyId: 'chat_1', parentEventId: null } } };
        render(<TryOnPage />);
        await waitFor(() => expect(calls('tryon_opened')).toHaveLength(1));

        await user.click(screen.getByRole('button', { name: 'Chino Chino' })); // replaces the jeans
        await user.click(screen.getByRole('button', { name: 'tryOn.generate' }));
        await waitFor(() => expect(calls('tryon_generated')).toHaveLength(1));
        const generated = calls('tryon_generated')[0];
        expect(generated).toMatchObject({
            source: 'chat_john', baseItemIds: ['s1', 'j1'], outcome: 'ok',
            journeyId: 'chat_1', parentEventId: 'ev_1',
        });
        expect(generated.items.map((i) => i.id)).toEqual(['s1', 'c1']);

        await user.click(screen.getByRole('button', { name: 'tryOn.tryAnother' }));
        await user.click(screen.getByRole('button', { name: 'tryOn.generate' }));
        await waitFor(() => expect(h.generateImage).toHaveBeenCalledTimes(2));
        expect(calls('tryon_generated')).toHaveLength(1);
    });

    it('records a failed generation with its outcome', async () => {
        const user = userEvent.setup();
        h.generateImage.mockRejectedValue(Object.assign(new Error('limit'), { code: 'LIMIT_REACHED' }));
        render(<TryOnPage />);
        await user.click(screen.getByRole('button', { name: 'Camisa Camisa' }));
        await user.click(screen.getByRole('button', { name: 'tryOn.generate' }));
        await waitFor(() => expect(calls('tryon_generated')).toHaveLength(1));
        expect(calls('tryon_generated')[0]).toMatchObject({ source: 'manual', outcome: 'limit', baseItemIds: null });
        expect(calls('tryon_opened')).toHaveLength(0);
    });

    it('records saved outfits and gallery saves with their refs', async () => {
        const user = userEvent.setup();
        render(<TryOnPage />);
        await user.click(screen.getByRole('button', { name: 'Camisa Camisa' }));
        await user.click(screen.getByRole('button', { name: 'Salvar look' }));
        await waitFor(() => expect(calls('outfit_saved')).toHaveLength(1));
        expect(calls('outfit_saved')[0]).toMatchObject({ refs: { outfitId: 'o-new', galleryId: null } });

        await user.click(screen.getByRole('button', { name: 'tryOn.generate' }));
        await user.click(await screen.findByRole('button', { name: 'tryOn.saveGallery' }));
        await waitFor(() => expect(calls('gallery_saved')).toHaveLength(1));
        const saved = calls('gallery_saved')[0];
        expect(saved.refs).toEqual({ outfitId: null, galleryId: 'g-new' });
        expect(saved.items.map((i) => i.id)).toEqual(['s1']);
    });

    it('marks a look composed from a saved outfit as saved_outfit', async () => {
        const user = userEvent.setup();
        h.outfits = [{ id: 'o1', name: 'Look de sexta', itemIds: ['s1', 'j1'] }];
        render(<TryOnPage />);
        await user.click(await screen.findByRole('button', { name: 'Look de sexta' }));
        await user.click(screen.getByRole('button', { name: 'tryOn.generate' }));
        await waitFor(() => expect(calls('tryon_generated')).toHaveLength(1));
        expect(calls('tryon_generated')[0]).toMatchObject({
            source: 'saved_outfit', baseItemIds: ['s1', 'j1'], refs: { outfitId: 'o1', galleryId: null },
        });
    });

    it('keeps the try-on working when nothing can be recorded', async () => {
        const user = userEvent.setup();
        // The real service returns null instead of an id when it cannot record.
        h.unrecordable = true;
        h.location = { state: { preselect: ['s1'], history: { source: 'daily', journeyId: 'daily_2026-12-19', parentEventId: 'sug_x' } } };
        render(<TryOnPage />);
        await waitFor(() => expect(calls('tryon_opened')).toHaveLength(1));
        await user.click(screen.getByRole('button', { name: 'Salvar look' }));
        await waitFor(() => expect(h.saveOutfit).toHaveBeenCalledTimes(1));
        await user.click(screen.getByRole('button', { name: 'tryOn.generate' }));
        await user.click(await screen.findByRole('button', { name: 'tryOn.saveGallery' }));
        await waitFor(() => expect(h.saveGalleryItem).toHaveBeenCalledTimes(1));
        // With no opened event to point at, later events fall back to the suggestion.
        expect(calls('tryon_generated')[0]).toMatchObject({ parentEventId: 'sug_x', outcome: 'ok' });
    });
});
