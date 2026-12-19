import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
    user: { uid: 'u1' },
    record: vi.fn(),
}));

vi.mock('../services/auth/firebaseConfig', () => ({ db: {}, auth: { currentUser: null } }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: h.user }) }));
vi.mock('../services/storage/lookHistoryService', async () => {
    const actual = await vi.importActual('../services/storage/lookHistoryService');
    return { ...actual, recordSuggestionShown: (...args) => h.record(...args) };
});

import { SUGGESTION_SETTLE_TIMEOUT_MS, SUGGESTION_STABLE_MS, useSuggestionHistory } from './useSuggestionHistory';

const shirt = { id: '1', category: 'tops' };
const jeans = { id: '2', category: 'bottoms' };
const shoes = { id: '3', category: 'shoes' };
const READY = { weather: { status: 'ready', tempC: 20 }, dailyContext: { status: 'ready', connected: false } };

let visibility = 'visible';

beforeEach(() => {
    vi.useFakeTimers();
    h.user = { uid: 'u1' };
    h.record.mockReset();
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

const render = (props) => renderHook((p) => useSuggestionHistory(p), {
    initialProps: { outfit: [shirt, jeans], allItems: [shirt, jeans], ...props },
});

describe('useSuggestionHistory', () => {
    it('records once the context settled and the look stayed on screen', () => {
        render(READY);
        act(() => { vi.advanceTimersByTime(SUGGESTION_STABLE_MS - 1); });
        expect(h.record).not.toHaveBeenCalled();
        act(() => { vi.advanceTimersByTime(1); });
        expect(h.record).toHaveBeenCalledTimes(1);
        expect(h.record.mock.calls[0][0]).toMatchObject({ outfit: [shirt, jeans], weather: READY.weather, seed: expect.any(String) });
    });

    it('waits for weather and calendar, up to the timeout', () => {
        render({ weather: { status: 'loading' }, dailyContext: { status: 'loading' } });
        act(() => { vi.advanceTimersByTime(SUGGESTION_SETTLE_TIMEOUT_MS - 1); });
        expect(h.record).not.toHaveBeenCalled();
        act(() => { vi.advanceTimersByTime(1); });
        act(() => { vi.advanceTimersByTime(SUGGESTION_STABLE_MS); });
        expect(h.record).toHaveBeenCalledTimes(1);
    });

    it('records the look that settled, not the transient first render', () => {
        const { rerender } = render({ weather: { status: 'loading' }, dailyContext: READY.dailyContext });
        rerender({ outfit: [shirt, jeans, shoes], allItems: [shirt, jeans, shoes], ...READY });
        act(() => { vi.advanceTimersByTime(SUGGESTION_STABLE_MS); });
        expect(h.record).toHaveBeenCalledTimes(1);
        expect(h.record.mock.calls[0][0].outfit).toEqual([shirt, jeans, shoes]);
    });

    it('does not record while the tab is hidden, and records once it becomes visible', () => {
        visibility = 'hidden';
        render(READY);
        act(() => { vi.advanceTimersByTime(SUGGESTION_STABLE_MS * 3); });
        expect(h.record).not.toHaveBeenCalled();
        visibility = 'visible';
        act(() => { document.dispatchEvent(new Event('visibilitychange')); });
        act(() => { vi.advanceTimersByTime(SUGGESTION_STABLE_MS); });
        expect(h.record).toHaveBeenCalledTimes(1);
    });

    it('does nothing for a signed-out user or an empty look', () => {
        h.user = null;
        const { result } = render(READY);
        act(() => { result.current.flush(); vi.advanceTimersByTime(SUGGESTION_STABLE_MS * 2); });
        expect(h.record).not.toHaveBeenCalled();

        h.user = { uid: 'u1' };
        const empty = render({ outfit: [], allItems: [], ...READY });
        expect(empty.result.current.info).toBeNull();
        act(() => { vi.advanceTimersByTime(SUGGESTION_STABLE_MS * 2); });
        expect(h.record).not.toHaveBeenCalled();
    });

    it('exposes the ids the try-on carries and records right away on flush', () => {
        const { result } = render({ weather: { status: 'loading' }, dailyContext: { status: 'loading' } });
        expect(result.current.info).toMatchObject({ eventId: expect.stringMatching(/^sug_/), journeyId: expect.stringMatching(/^daily_/) });
        act(() => { result.current.flush(); });
        expect(h.record).toHaveBeenCalledTimes(1);
    });
});
