import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom';

/** Element a URL hash points at, or null. A malformed hash ("#%") must not take the page down. */
export function anchorTarget(hash) {
    if (!hash || hash.length < 2) return null;
    try {
        return document.getElementById(decodeURIComponent(hash.slice(1)));
    } catch {
        return null;
    }
}

/** Brings an element to the middle of the screen, without animation for whoever asked for less motion. */
export function scrollToMiddle(element) {
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    element?.scrollIntoView?.({ block: 'center', behavior: still ? 'auto' : 'smooth' });
}

/**
 * After following a link inside the store, keyboard and screen-reader users
 * start at the new page's title instead of at the top of the document. The
 * first load is left alone: there the browser already does the right thing.
 *
 * @param {() => HTMLElement|null} findTarget
 * @param {boolean} ready false while the target is not on the page yet
 */
export function useFocusOnArrival(findTarget, ready = true) {
    const pending = useRef(useNavigationType() === 'PUSH');
    const find = useRef(findTarget);
    useEffect(() => { find.current = findTarget; }, [findTarget]);
    useEffect(() => {
        if (!ready || !pending.current) return;
        pending.current = false;
        // The page already scrolled to the right place.
        find.current()?.focus({ preventScroll: true });
    }, [ready]);
}

/**
 * Open bag = `?sacola=1` in the address. "Back" is how most phones close a
 * panel: with the bag as its own step in the history, it closes the bag and
 * leaves the page where it was. The same address also opens the bag on
 * arrival, for a "continue your purchase" link; with a list of pieces instead
 * of the 1, it is open while they go in (useBagFromLink.js).
 */
export function useBagInAddress() {
    const location = useLocation();
    const navigate = useNavigate();
    // The bag also opens when an "add" that took a few seconds ends: by then
    // the address may be another one, so it is read when it happens.
    const latest = useRef(location);
    useEffect(() => { latest.current = location; }, [location]);

    const isOpen = Boolean(new URLSearchParams(location.search).get('sacola'));

    const open = useCallback(() => {
        const { pathname, search, hash } = latest.current;
        const params = new URLSearchParams(search);
        const current = params.get('sacola');
        if (current === '1') return;
        params.set('sacola', '1');
        // The list of a link is this same step: left behind, "back" would fill the bag again.
        navigate({ pathname, search: `?${params}`, hash }, current ? { replace: true } : { state: { bagStep: true } });
    }, [navigate]);

    const close = useCallback(() => {
        const { pathname, search, hash, state } = latest.current;
        const params = new URLSearchParams(search);
        if (!params.get('sacola')) return;
        if (state?.bagStep) {
            navigate(-1);
            return;
        }
        params.delete('sacola');
        const rest = params.toString();
        navigate({ pathname, search: rest ? `?${rest}` : '', hash }, { replace: true });
    }, [navigate]);

    return useMemo(() => ({ isOpen, open, close }), [isOpen, open, close]);
}
