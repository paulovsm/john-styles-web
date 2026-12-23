import { useEffect, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useWardrobeContext } from '../contexts/WardrobeContext';
import { storageService } from '../services/storage/hybridStorageService';
import { recordWardrobeSnapshot } from '../services/storage/lookHistoryService';

/** Let the cloud merge finish first: a snapshot of a half-synced closet lies. */
export const SNAPSHOT_DELAY_MS = 5000;
export const SNAPSHOT_MAX_ATTEMPTS = 4;

/**
 * Records the month's wardrobe snapshot (the first one is the history's
 * baseline) from the dashboard. At most one per calendar month, enforced by
 * the event's deterministic id; invisible to the user.
 */
export function useWardrobeSnapshotHistory() {
    const { currentUser } = useAuth();
    const { allItems } = useWardrobeContext();
    const itemsRef = useRef(allItems);
    useEffect(() => {
        itemsRef.current = allItems;
    }, [allItems]);

    const uid = currentUser?.uid || null;
    useEffect(() => {
        if (!uid) return undefined;
        let attempts = 0;
        let timer = null;
        const attempt = () => {
            attempts += 1;
            if (storageService.getSyncStatus() && attempts < SNAPSHOT_MAX_ATTEMPTS) {
                timer = setTimeout(attempt, SNAPSHOT_DELAY_MS);
                return;
            }
            recordWardrobeSnapshot(itemsRef.current);
        };
        timer = setTimeout(attempt, SNAPSHOT_DELAY_MS);
        return () => clearTimeout(timer);
    }, [uid]);
}
