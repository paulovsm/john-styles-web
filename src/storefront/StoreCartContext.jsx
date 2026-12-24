import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
    StoreError,
    createCart,
    createCheckout,
    getCart,
    isCheckoutUrl,
    removeLineItem,
    setLineItem,
    updateLineItem,
} from './storeApi.js';
import { canCheckout, linesToSet } from './cart.js';

/**
 * Cart state for the store routes only (mounted by StoreLayout).
 *
 * The cart lives in Nuvemshop. Locally we persist only its id and, once the
 * shopper opened the checkout, the address to go back to. Prices, quantities
 * and availability are always the API's last answer, read again when the store
 * opens and when the tab comes back into view, so a stale price is never
 * presented as current.
 */

export const CART_STORAGE_KEY = 'fleek-store-cart';

/** `{ id, checkoutUrl }`, or null. The storage is read inside the try: a browser may refuse even that. */
export function readStoredCart(storage) {
    try {
        const parsed = JSON.parse((storage ?? globalThis.localStorage)?.getItem(CART_STORAGE_KEY) || 'null');
        if (typeof parsed?.id !== 'string' || !/^cart_[A-Za-z0-9_-]+$/.test(parsed.id)) return null;
        return { id: parsed.id, checkoutUrl: isCheckoutUrl(parsed.checkoutUrl) ? parsed.checkoutUrl : null };
    } catch {
        return null;
    }
}

function storeCart(entry, storage) {
    try {
        const target = storage ?? globalThis.localStorage;
        if (entry) target?.setItem(CART_STORAGE_KEY, JSON.stringify({ id: entry.id, checkoutUrl: entry.checkoutUrl || undefined }));
        else target?.removeItem(CART_STORAGE_KEY);
    } catch {
        // Private mode / quota: the cart still works for this page view.
    }
}

const StoreCartContext = createContext(null);

export function useStoreCart() {
    const context = useContext(StoreCartContext);
    if (!context) throw new Error('useStoreCart must be used inside StoreCartProvider');
    return context;
}

export function friendlyCartError(error) {
    switch (error?.code) {
    case 'NETWORK':
        return 'Sem conexão com a loja. Verifique a internet e tente de novo.';
    case 'BLOCKED':
    case 'CART_UNAVAILABLE':
        return 'O estoque de uma peça mudou. Ajuste a sacola para continuar.';
    case 'REJECTED':
        return 'Esta peça não está mais à venda na loja.';
    default:
        return 'A loja não respondeu agora. Tente de novo em instantes.';
    }
}

/**
 * The API gives the same answer for a cart that expired and for one that
 * became an order. After the checkout was opened we cannot tell which, so the
 * text must be right for both.
 */
const CLOSED_AFTER_CHECKOUT = 'Sua sacola anterior foi encerrada. Se você concluiu a compra, seu pedido não muda. Se não, é só escolher as peças de novo.';
const EXPIRED = 'Sua sacola anterior expirou. Escolha as peças de novo.';
const REPLACED = 'Sua sacola anterior foi encerrada. Esta é uma nova, só com o que você acabou de adicionar.';
const REPLACED_WHILE_PAYING = 'Sua sacola anterior está em pagamento. Esta é uma nova, só com o que você acabou de adicionar.';
const FROM_LINK = 'Sacola montada pelo link. Confira peça, cor e tamanho antes de finalizar.';
const ALSO_IN_BAG = 'O que já estava na sua sacola continua aqui.';

/** Whether the bag is on screen, for a provider mounted without an address to keep it in. */
function useBagInMemory() {
    const [isOpen, setIsOpen] = useState(false);
    return useMemo(() => ({ isOpen, open: () => setIsOpen(true), close: () => setIsOpen(false) }), [isOpen]);
}

/** `panel` = { isOpen, open, close }; the store passes the one kept in the address (`useBagInAddress`). */
export function StoreCartProvider({ children, api: apiOverride, panel: panelFromProps }) {
    const api = useMemo(() => ({
        createCart, createCheckout, getCart, removeLineItem, setLineItem, updateLineItem, ...apiOverride,
    }), [apiOverride]);
    const panelInMemory = useBagInMemory();
    const { isOpen, open: openPanel, close: closePanel } = panelFromProps ?? panelInMemory;

    const [cart, setCart] = useState(null);
    const [status, setStatus] = useState('idle'); // idle | loading | ready | error
    const [error, setError] = useState('');
    const [unfinished, setUnfinished] = useState(null); // { items, options } of an add that stopped halfway
    const [notice, setNotice] = useState(null); // { text, checkoutUrl? }
    const [paying, setPaying] = useState(null); // { checkoutUrl } while the API holds the cart for a payment
    const [busy, setBusy] = useState(false);
    // What just happened to the bag, in words: shown at its top and read aloud.
    const [announcement, setAnnouncement] = useState('');

    const bagRef = useRef(null); // { id, checkoutUrl }
    // The API's last answer while it still counts as current. Null means "read
    // the cart before computing on it": the API sets quantities, so adding on
    // top of an outdated number could take pieces out of the bag.
    const latestRef = useRef(null);
    // Cart writes are chained so two fast taps never race (e.g. creating two carts).
    const queueRef = useRef(Promise.resolve());

    const enqueue = useCallback((task) => {
        const run = queueRef.current.then(() => {
            // Another tab may have opened or replaced the bag: what is stored wins.
            const stored = readStoredCart();
            if (stored) {
                if (stored.id !== bagRef.current?.id) latestRef.current = null;
                bagRef.current = stored;
            }
            return task();
        });
        queueRef.current = run.catch(() => {});
        return run;
    }, []);

    const adopt = useCallback((next) => {
        const checkoutUrl = bagRef.current?.id === next.id ? bagRef.current.checkoutUrl : null;
        bagRef.current = { id: next.id, checkoutUrl };
        latestRef.current = next;
        storeCart(bagRef.current);
        setCart(next);
        setPaying(null);
        setStatus('ready');
        setError('');
        setUnfinished(null);
    }, []);

    const forgetBag = useCallback(() => {
        bagRef.current = null;
        latestRef.current = null;
        storeCart(null);
        setCart(null);
        setPaying(null);
    }, []);

    /** Handles a bag the API no longer opens: paid, expired or in payment. False for any other error. */
    const leaveBag = useCallback((err) => {
        const checkoutUrl = bagRef.current?.checkoutUrl || null;
        if (err?.code === 'CART_LOCKED') {
            latestRef.current = null;
            setCart(null);
            setPaying({ checkoutUrl });
        } else if (err?.code === 'CART_NOT_FOUND') {
            forgetBag();
            setNotice({ text: checkoutUrl ? CLOSED_AFTER_CHECKOUT : EXPIRED });
        } else {
            return false;
        }
        setStatus('ready');
        setError('');
        return true;
    }, [forgetBag]);

    const refresh = useCallback(() => enqueue(async () => {
        if (!bagRef.current) {
            setStatus('ready');
            return null;
        }
        latestRef.current = null;
        setStatus((current) => (current === 'ready' ? current : 'loading'));
        try {
            const next = await api.getCart(bagRef.current.id);
            adopt(next);
            return next;
        } catch (err) {
            if (leaveBag(err)) return null;
            setStatus('error');
            setError(friendlyCartError(err));
            return null;
        }
    }), [adopt, api, enqueue, leaveBag]);

    useEffect(() => {
        refresh();
        // Back to this tab: another one, or the checkout, may have changed the bag.
        const onVisible = () => {
            if (document.visibilityState === 'visible') refresh();
        };
        document.addEventListener('visibilitychange', onVisible);
        return () => document.removeEventListener('visibilitychange', onVisible);
    }, [refresh]);

    /**
     * Puts pieces in the bag ([{ productId, variantId, quantity, stock }]) in
     * one queued operation; see `linesToSet` for what `intent` means.
     *
     * Resolves to { status, message? }:
     *   'added'   → the bag opens
     *   'already' → nothing to send: the bag has it all, or all the stock
     *   'partial' → some pieces went in before a failure; the bag opens and says so
     *   'failed'  → nothing went in; the caller shows `message` next to its button
     *
     * The bag says "`label` na sacola.", or `message` when that is not enough.
     */
    const addItems = useCallback((items, { label, message: said, intent = 'more' } = {}) => enqueue(async () => {
        setBusy(true);
        setNotice(null);
        setAnnouncement('');
        let answered = null; // the API's last answer in this operation: what really is in the bag
        let replaced = null;

        const run = async () => {
            if (bagRef.current && !latestRef.current) latestRef.current = await api.getCart(bagRef.current.id);
            const lines = linesToSet(latestRef.current, items, intent);
            for (const line of lines) {
                if (!bagRef.current) adopt(await api.createCart());
                answered = await api.setLineItem(bagRef.current.id, line);
                latestRef.current = answered;
            }
            return lines.length;
        };

        try {
            let changed;
            try {
                changed = await run();
            } catch (err) {
                if (err?.code !== 'CART_NOT_FOUND' && err?.code !== 'CART_LOCKED') throw err;
                // Paid, expired or in payment: every piece goes to a new bag, once.
                replaced = err.code === 'CART_LOCKED'
                    ? { text: REPLACED_WHILE_PAYING, checkoutUrl: bagRef.current?.checkoutUrl || null }
                    : { text: REPLACED };
                forgetBag();
                answered = null;
                changed = await run();
            }
            if (answered) adopt(answered);
            if (replaced) setNotice(replaced);
            if (changed === 0) return { status: 'already' };
            setAnnouncement(said || (label ? `${label} na sacola.` : 'Peça na sacola.'));
            openPanel();
            return { status: 'added' };
        } catch (err) {
            const message = friendlyCartError(err);
            if (!answered) return { status: 'failed', message };
            // The earlier pieces are in the Nuvemshop cart: show them instead of
            // a stale bag that invites adding them again.
            adopt(answered);
            setError(`Nem todas as peças entraram na sacola. ${message}`);
            setUnfinished({ items, options: { label, message: said, intent } });
            openPanel();
            return { status: 'partial', message };
        } finally {
            setBusy(false);
        }
    }), [adopt, api, enqueue, forgetBag, openPanel]);

    /**
     * Pieces chosen by a link, as `matchBagLink` gives them. Resolves like
     * `addItems`. Unless it failed, the bag ends up open and tells what came of
     * the link: no button was tapped, so nothing else would say it.
     */
    const addFromLink = useCallback(async ({ items, problems }) => {
        const result = items.length > 0
            ? await addItems(items, { message: FROM_LINK, intent: 'complete' })
            : { status: 'already' };
        if (result.status === 'failed') return result;
        const others = items.length > 0
            && latestRef.current?.lines.some((line) => !items.some((item) => item.variantId === line.variantId));
        const text = [...problems, others && ALSO_IN_BAG].filter(Boolean).join(' ');
        if (text) setNotice((current) => ({ ...current, text: [current?.text, text].filter(Boolean).join(' ') }));
        if (result.status === 'already') {
            if (items.length > 0) setAnnouncement(FROM_LINK);
            openPanel();
        }
        return result;
    }, [addItems, openPanel]);

    const mutateLine = useCallback((operation, done = '') => enqueue(async () => {
        if (!bagRef.current) return false;
        setBusy(true);
        setError('');
        setAnnouncement('');
        try {
            adopt(await operation(bagRef.current.id));
            setAnnouncement(done);
            return true;
        } catch (err) {
            if (leaveBag(err)) return false;
            if (err?.code === 'LINE_ITEM_NOT_FOUND') {
                // Already removed in another tab: show the bag as it is.
                const current = await api.getCart(bagRef.current.id).catch(() => null);
                if (current) {
                    adopt(current);
                    return true;
                }
            }
            setError(friendlyCartError(err));
            return false;
        } finally {
            setBusy(false);
        }
    }), [adopt, api, enqueue, leaveBag]);

    /** "Tentar de novo": finishes the add that stopped halfway, or reads the bag again. */
    const retry = useCallback(() => (
        unfinished ? addItems(unfinished.items, unfinished.options) : refresh()
    ), [addItems, refresh, unfinished]);

    /** `label` names the piece in the message: "Polo Piquet Pima Lisa, Preto, M saiu da sacola." */
    const removeLine = useCallback((lineId, label) => mutateLine(
        (cartId) => api.removeLineItem(cartId, lineId),
        label ? `${label} saiu da sacola.` : 'Peça removida da sacola.',
    ), [api, mutateLine]);

    const setQuantity = useCallback((lineId, quantity, label) => (
        quantity <= 0 ? removeLine(lineId, label) : mutateLine((cartId) => api.updateLineItem(cartId, lineId, quantity))
    ), [api, mutateLine, removeLine]);

    /** Resolves to the checkout URL; the caller navigates. Never fakes one. */
    const checkout = useCallback(() => enqueue(async () => {
        if (!bagRef.current) throw new StoreError('EMPTY', 'Sacola vazia.');
        setBusy(true);
        setError('');
        try {
            // Revalidate right before leaving: stock may have changed since the drawer opened.
            const fresh = await api.getCart(bagRef.current.id);
            adopt(fresh);
            if (!canCheckout(fresh)) throw new StoreError('BLOCKED', 'Ajuste a sacola para continuar.');
            const url = await api.createCheckout(fresh.id);
            bagRef.current = { id: fresh.id, checkoutUrl: url };
            storeCart(bagRef.current);
            return { cart: fresh, url };
        } catch (err) {
            if (!leaveBag(err)) setError(friendlyCartError(err));
            throw err;
        } finally {
            setBusy(false);
        }
    }), [adopt, api, enqueue, leaveBag]);

    /** Leaves the cart in payment alone (it is not cancelled) and starts with an empty bag. */
    const startNewBag = useCallback(() => enqueue(async () => {
        forgetBag();
        setNotice(null);
        setError('');
        setStatus('ready');
    }), [enqueue, forgetBag]);

    const value = useMemo(() => ({
        cart,
        status,
        error,
        notice,
        paying,
        busy,
        isOpen,
        announcement,
        count: cart?.totalQuantity || 0,
        open: () => {
            setAnnouncement('');
            openPanel();
        },
        close: closePanel,
        refresh,
        retry,
        addItems,
        addFromLink,
        setQuantity,
        removeLine,
        checkout,
        startNewBag,
        dismissNotice: () => setNotice(null),
    }), [
        addFromLink, addItems, announcement, busy, cart, checkout, closePanel, error, isOpen, notice, openPanel, paying,
        refresh, removeLine, retry, setQuantity, startNewBag, status,
    ]);

    return <StoreCartContext.Provider value={value}>{children}</StoreCartContext.Provider>;
}
