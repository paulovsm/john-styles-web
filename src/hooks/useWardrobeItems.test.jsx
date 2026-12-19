import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
    added: vi.fn(),
    updated: vi.fn(),
    removed: vi.fn(),
}));

vi.mock('./useLocalStorage', async () => {
    const React = await vi.importActual('react');
    return { useLocalStorage: (_key, initial) => React.useState(initial) };
});
vi.mock('../services/storage/hybridStorageService', () => ({ STORAGE_KEYS: { WARDROBE: 'w' } }));
vi.mock('../services/storage/firestoreService', () => ({ firestoreService: { deleteImage: vi.fn().mockResolvedValue(true) } }));
vi.mock('../services/storage/lookHistoryService', () => ({
    recordItemAdded: (...a) => h.added(...a),
    recordItemUpdated: (...a) => h.updated(...a),
    recordItemRemoved: (...a) => h.removed(...a),
}));

import { useWardrobeItems } from './useWardrobeItems';

beforeEach(() => vi.clearAllMocks());

describe('useWardrobeItems look-history lifecycle', () => {
    it('records each add, edit and removal exactly once, with the piece as it was', async () => {
        const { result } = renderHook(() => useWardrobeItems());

        act(() => { result.current.addItem({ id: 'a1', name: 'Camisa', colors: ['Branco'] }); });
        expect(h.added).toHaveBeenCalledTimes(1);
        expect(h.added.mock.calls[0][0]).toMatchObject({ id: 'a1', name: 'Camisa' });

        act(() => { result.current.updateItem('a1', { colors: ['Azul'] }); });
        expect(h.updated).toHaveBeenCalledTimes(1);
        expect(h.updated.mock.calls[0][0].colors).toEqual(['Branco']);
        expect(h.updated.mock.calls[0][1].colors).toEqual(['Azul']);
        expect(result.current.items[0].colors).toEqual(['Azul']);

        await act(async () => { await result.current.removeItem('a1'); });
        expect(h.removed).toHaveBeenCalledTimes(1);
        expect(h.removed.mock.calls[0][0]).toMatchObject({ id: 'a1', colors: ['Azul'] });
        expect(result.current.items).toEqual([]);
    });

    it('assigns the id before recording an added piece', () => {
        const { result } = renderHook(() => useWardrobeItems());
        act(() => { result.current.addItem({ name: 'Sem id' }); });
        const recorded = h.added.mock.calls[0][0];
        expect(recorded.id).toBeTruthy();
        expect(result.current.items[0].id).toBe(recorded.id);
    });

    it('records nothing for an unknown id', async () => {
        const { result } = renderHook(() => useWardrobeItems());
        act(() => { result.current.updateItem('missing', { colors: ['x'] }); });
        await act(async () => { await result.current.removeItem('missing'); });
        expect(h.updated).not.toHaveBeenCalled();
        expect(h.removed).not.toHaveBeenCalled();
    });
});
