import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { todayKey } from '../utils/outfitOfTheDay';
import { describeSuggestion, recordSuggestionShown } from '../services/storage/lookHistoryService';

/** Longest wait for weather/calendar before recording with what is known. */
export const SUGGESTION_SETTLE_TIMEOUT_MS = 4000;
/** The look must stay on a visible page this long to count as shown. */
export const SUGGESTION_STABLE_MS = 1500;

/**
 * Records the daily suggestion as shown (history: suggestion_shown) once it
 * is a real impression: weather and calendar have settled (or timed out), the
 * same look stayed on screen for a moment, and the tab is visible. The card
 * renders before its context arrives and the look can change when it does;
 * recording on first render would log a look nobody saw.
 *
 * Invisible: no state reaches the UI. Returns the ids the try-on navigation
 * carries, and `flush` to record immediately (a tap on "try on" proves the
 * look was seen).
 */
export function useSuggestionHistory({ outfit, allItems, weather, dailyContext }) {
    const { currentUser } = useAuth();
    const info = useMemo(() => describeSuggestion({ outfit }), [outfit]);
    const [timedOut, setTimedOut] = useState(false);

    useEffect(() => {
        const timer = setTimeout(() => setTimedOut(true), SUGGESTION_SETTLE_TIMEOUT_MS);
        return () => clearTimeout(timer);
    }, []);

    const weatherSettled = (weather?.status ?? 'unavailable') !== 'loading';
    const calendarSettled = (dailyContext?.status ?? 'ready') !== 'loading';
    const settled = timedOut || (weatherSettled && calendarSettled);

    const latest = useRef(null);
    useEffect(() => {
        latest.current = { outfit, allItems, weather, dailyContext };
    });

    const record = useCallback(() => {
        const current = latest.current;
        if (!current) return;
        recordSuggestionShown({ ...current, seed: todayKey() });
    }, []);

    const eventId = info?.eventId || null;
    useEffect(() => {
        if (!currentUser || !eventId || !settled || typeof document === 'undefined') return undefined;
        let timer = null;
        const schedule = () => {
            clearTimeout(timer);
            if (document.visibilityState === 'visible') timer = setTimeout(record, SUGGESTION_STABLE_MS);
        };
        schedule();
        document.addEventListener('visibilitychange', schedule);
        return () => {
            clearTimeout(timer);
            document.removeEventListener('visibilitychange', schedule);
        };
    }, [currentUser, eventId, settled, record]);

    const flush = useCallback(() => {
        if (currentUser && eventId) record();
    }, [currentUser, eventId, record]);

    return { info, flush };
}
