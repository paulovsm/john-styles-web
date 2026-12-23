import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
    StoreError,
    addLineItem,
    createCart,
    createCheckout,
    getCart,
    removeLineItem,
    updateLineItem,
} from './storeApi.js';
import { canCheckout } from './cart.js';

/**
 * Cart state for the store routes only (mounted by StoreLayout).
 *
 * The cart lives in Nuvemshop. Locally we persist only its id: prices,
 * quantities and availability are always the API's last answer, revalidated
 * when the store opens, so a stale price is never presented as current.
 */

export const CART_STORAGE_KEY = 'fleek-store-cart';

export function readStoredCartId(storage = globalThis.localStorage) {
    try {
        const raw = storage?.getItem(CART_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return typeof parsed?.id === 'string' && /^cart_[A-Za-z0-9_-]+$/.test(parsed.id) ? parsed.id : null;
    } catch {
        return null;
    }
}

export function storeCartId(id, storage = globalThis.localStorage) {
    try {
        if (id) storage?.setItem(CART_STORAGE_KEY, JSON.stringify({ id }));
        else storage?.removeItem(CART_STORAGE_KEY);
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
    if (error?.code === 'NETWORK') return 'Sem conexão com a loja. Verifique a internet e tente de novo.';
    if (error?.code === 'CART_NOT_FOUND') return 'Sua sacola anterior expirou. Adicione as peças de novo.';
    if (error?.code === 'BLOCKED') return 'O estoque de uma peça mudou. Ajuste a sacola para continuar.';
    return 'A loja não respondeu agora. Tente de novo em instantes.';
}

export function StoreCartProvider({ children, api: apiOverride }) {
    const api = useMemo(() => ({
        addLineItem, createCart, createCheckout, getCart, removeLineItem, updateLineItem, ...apiOverride,
    }), [apiOverride]);

    const [cart, setCart] = useState(null);
    const [status, setStatus] = useState('idle'); // idle | loading | ready | error
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [busy, setBusy] = useState(false);
    const [isOpen, setIsOpen] = useState(false);
    const [announcement, setAnnouncement] = useState('');
    const cartIdRef = useRef(readStoredCartId());
    // Cart writes are chained so two fast taps never race (e.g. creating two carts).
    const queueRef = useRef(Promise.resolve());

    const enqueue = useCallback((task) => {
        const run = queueRef.current.then(task, task);
        queueRef.current = run.catch(() => {});
        return run;
    }, []);

    const adopt = useCallback((nextCart) => {
        cartIdRef.current = nextCart?.id || null;
        storeCartId(cartIdRef.current);
        setCart(nextCart);
        setStatus('ready');
        setError('');
    }, []);

    const forgetCart = useCallback(() => {
        cartIdRef.current = null;
        storeCartId(null);
        setCart(null);
    }, []);

    const refresh = useCallback(() => enqueue(async () => {
        if (!cartIdRef.current) {
            setStatus('ready');
            return null;
        }
        setStatus((current) => (current === 'ready' ? current : 'loading'));
        try {
            const next = await api.getCart(cartIdRef.current);
            adopt(next);
            return next;
        } catch (err) {
            if (err?.code === 'CART_NOT_FOUND' || err?.status === 404) {
                forgetCart();
                setNotice(friendlyCartError({ code: 'CART_NOT_FOUND' }));
                setStatus('ready');
                return null;
            }
            setStatus('error');
            setError(friendlyCartError(err));
            return null;
        }
    }), [adopt, api, enqueue, forgetCart]);

    useEffect(() => {
        refresh();
    }, [refresh]);

    const ensureCart = useCallback(async () => {
        if (cartIdRef.current) return cartIdRef.current;
        const created = await api.createCart();
        adopt(created);
        return created.id;
    }, [adopt, api]);

    /**
     * Adds lines ([{productId, variantId, quantity}]) in one queued operation.
     * If the stored cart expired, a fresh one is created and the add retried once.
     */
    const addItems = useCallback((items, { label } = {}) => enqueue(async () => {
        setBusy(true);
        setError('');
        setNotice('');
        // Last cart the API answered. If a later line fails, the earlier ones are
        // already in the Nuvemshop cart: show them instead of a stale bag that
        // invites adding them again.
        let next = null;
        try {
            for (const item of items) {
                try {
                    next = await api.addLineItem(await ensureCart(), item);
                } catch (err) {
                    if (err?.code !== 'CART_NOT_FOUND') throw err;
                    forgetCart();
                    next = await api.addLineItem(await ensureCart(), item);
                }
            }
            adopt(next);
            setAnnouncement(label ? `${label} na sacola.` : 'Peça adicionada à sacola.');
            setIsOpen(true);
            return true;
        } catch (err) {
            if (next) adopt(next);
            setError(friendlyCartError(err));
            setAnnouncement(friendlyCartError(err));
            return false;
        } finally {
            setBusy(false);
        }
    }), [adopt, api, enqueue, ensureCart, forgetCart]);

    const mutateLine = useCallback((operation) => enqueue(async () => {
        if (!cartIdRef.current) return false;
        setBusy(true);
        setError('');
        try {
            adopt(await operation(cartIdRef.current));
            return true;
        } catch (err) {
            if (err?.code === 'CART_NOT_FOUND') {
                forgetCart();
                setNotice(friendlyCartError(err));
            } else {
                setError(friendlyCartError(err));
            }
            return false;
        } finally {
            setBusy(false);
        }
    }), [adopt, enqueue, forgetCart]);

    const setQuantity = useCallback((lineId, quantity) => mutateLine((cartId) => (
        quantity <= 0 ? api.removeLineItem(cartId, lineId) : api.updateLineItem(cartId, lineId, quantity)
    )), [api, mutateLine]);

    const removeLine = useCallback((lineId) => mutateLine((cartId) => api.removeLineItem(cartId, lineId)), [api, mutateLine]);

    /** Resolves to the checkout URL; the caller navigates. Never fakes one. */
    const checkout = useCallback(() => enqueue(async () => {
        if (!cartIdRef.current) throw new StoreError('EMPTY', 'Sacola vazia.');
        setBusy(true);
        setError('');
        try {
            // Revalidate right before leaving: stock may have changed since the drawer opened.
            const fresh = await api.getCart(cartIdRef.current);
            adopt(fresh);
            if (!canCheckout(fresh)) throw new StoreError('BLOCKED', 'Ajuste a sacola para continuar.');
            return { cart: fresh, url: await api.createCheckout(cartIdRef.current) };
        } catch (err) {
            if (err?.code === 'CART_NOT_FOUND') {
                forgetCart();
                setNotice(friendlyCartError(err));
            } else {
                setError(friendlyCartError(err));
            }
            throw err;
        } finally {
            setBusy(false);
        }
    }), [adopt, api, enqueue, forgetCart]);

    const value = useMemo(() => ({
        cart,
        status,
        error,
        notice,
        busy,
        isOpen,
        announcement,
        count: cart?.totalQuantity || 0,
        open: () => setIsOpen(true),
        close: () => setIsOpen(false),
        refresh,
        addItems,
        setQuantity,
        removeLine,
        checkout,
        dismissNotice: () => setNotice(''),
    }), [addItems, announcement, busy, cart, checkout, error, isOpen, notice, refresh, removeLine, setQuantity, status]);

    return <StoreCartContext.Provider value={value}>{children}</StoreCartContext.Provider>;
}
