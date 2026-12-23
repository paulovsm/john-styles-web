import { useCallback, useEffect, useRef } from 'react';
import { useLocalStorage } from './useLocalStorage';
import { STORAGE_KEYS } from '../services/storage/hybridStorageService';
import { firestoreService } from '../services/storage/firestoreService';
import { recordItemAdded, recordItemRemoved, recordItemUpdated } from '../services/storage/lookHistoryService';

export function useWardrobeItems() {
    const [items, setItems] = useLocalStorage(STORAGE_KEYS.WARDROBE, []);

    // Latest list for the look history (item lifecycle events): recorded from
    // the callbacks, never from inside a state updater, which StrictMode runs
    // twice. Demo samples and signed-out users are skipped by the service.
    const itemsRef = useRef(items);
    useEffect(() => {
        itemsRef.current = items;
    }, [items]);

    // Stable identities: WardrobeContext memoises its value on these, and every
    // consumer (grid, filters, dashboard carousels, try-on) re-renders if they
    // change on each render.
    const addItem = useCallback((item) => {
        const newItem = { ...item, id: item.id || Date.now().toString() };
        setItems(prev => [...prev, newItem]);
        recordItemAdded(newItem);
    }, [setItems]);

    const removeItem = useCallback(async (id) => {
        const removed = itemsRef.current.find((item) => item.id === id);
        if (removed) recordItemRemoved(removed);
        // Update local state - this triggers useLocalStorage which triggers hybridStorageService
        // hybridStorageService will then handle the cloud sync (including deletion)
        setItems(prev => prev.filter(item => item.id !== id));

        // We can optionally try to delete the image directly here if we want immediate cleanup,
        // or let the service handle it. For now, let's keep image deletion here as it's separate from the data sync.
        try {
            await firestoreService.deleteImage(id);
        } catch (e) {
            console.warn('Failed to delete image for item:', id, e);
        }
    }, [setItems]);

    const updateItem = useCallback((id, updates) => {
        const before = itemsRef.current.find((item) => item.id === id);
        if (before) recordItemUpdated(before, { ...before, ...updates });
        setItems(prev => prev.map(item => {
            if (item.id !== id) return item;

            const nextItem = { ...item, ...updates };
            // Editing a legacy item into taxonomy V1 must also remove the old
            // field locally; otherwise the object spread above keeps it alive
            // and the next full Firestore write persists both schemas.
            if (nextItem.taxonomyVersion === 1 && nextItem.type) {
                delete nextItem.subcategory;
            }
            return nextItem;
        }));
    }, [setItems]);

    return { items, setItems, addItem, removeItem, updateItem };
}
