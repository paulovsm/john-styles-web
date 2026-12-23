import React, { useEffect } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CART_STORAGE_KEY, StoreCartProvider, readStoredCartId, useStoreCart } from './StoreCartContext';
import { StoreError } from './storeApi';

const cart = (id, lines = []) => ({
    id,
    currency: 'BRL',
    totalQuantity: lines.reduce((sum, line) => sum + line.quantity, 0),
    subtotal: 139.9,
    discount: 0,
    total: 139.9,
    lines,
});
const line = (overrides = {}) => ({
    id: 'l1', productId: 1, variantId: 2, name: 'Camiseta', options: ['Preto', 'M'], image: null,
    quantity: 1, unitPrice: 139.9, total: 139.9, status: 'available', availableQuantity: 3,
    canRemove: true, canUpdateQuantity: true, ...overrides,
});

let handle;
const capture = (value) => { handle = value; };

function Probe({ onValue }) {
    const value = useStoreCart();
    useEffect(() => { onValue(value); });
    return <p data-testid="count">{value.count}</p>;
}

function renderWith(api) {
    return render(<StoreCartProvider api={api}><Probe onValue={capture} /></StoreCartProvider>);
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('StoreCartProvider', () => {
    it('creates a cart on first add and persists only its id', async () => {
        const api = {
            createCart: vi.fn(async () => cart('cart_new')),
            addLineItem: vi.fn(async () => cart('cart_new', [line()])),
            getCart: vi.fn(),
        };
        renderWith(api);
        await act(async () => { await handle.addItems([{ productId: 1, variantId: 2, quantity: 1 }]); });
        expect(api.createCart).toHaveBeenCalledTimes(1);
        expect(api.addLineItem).toHaveBeenCalledWith('cart_new', { productId: 1, variantId: 2, quantity: 1 });
        expect(screen.getByTestId('count')).toHaveTextContent('1');
        expect(JSON.parse(localStorage.getItem(CART_STORAGE_KEY))).toEqual({ id: 'cart_new' });
        expect(handle.isOpen).toBe(true);
    });

    it('revalidates a stored cart with the API on load', async () => {
        localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ id: 'cart_old' }));
        const api = { getCart: vi.fn(async () => cart('cart_old', [line({ quantity: 2 })])) };
        renderWith(api);
        await waitFor(() => expect(screen.getByTestId('count')).toHaveTextContent('2'));
        expect(api.getCart).toHaveBeenCalledWith('cart_old');
    });

    it('forgets an expired cart instead of showing a ghost bag', async () => {
        localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ id: 'cart_gone' }));
        const api = { getCart: vi.fn(async () => { throw new StoreError('CART_NOT_FOUND', 'gone', 404); }) };
        renderWith(api);
        await waitFor(() => expect(handle.notice).toMatch(/expirou/));
        expect(localStorage.getItem(CART_STORAGE_KEY)).toBeNull();
        expect(handle.count).toBe(0);
    });

    it('recreates the cart once when adding to one that expired', async () => {
        localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ id: 'cart_gone' }));
        const api = {
            getCart: vi.fn(async () => cart('cart_gone')),
            createCart: vi.fn(async () => cart('cart_fresh')),
            addLineItem: vi.fn()
                .mockRejectedValueOnce(new StoreError('CART_NOT_FOUND', 'gone', 404))
                .mockResolvedValueOnce(cart('cart_fresh', [line()])),
        };
        renderWith(api);
        await waitFor(() => expect(api.getCart).toHaveBeenCalled());
        await act(async () => { await handle.addItems([{ productId: 1, variantId: 2, quantity: 1 }]); });
        expect(api.addLineItem).toHaveBeenLastCalledWith('cart_fresh', expect.any(Object));
        expect(readStoredCartId()).toBe('cart_fresh');
    });

    it('shows the lines already added when a later line of a multi-item add fails', async () => {
        const api = {
            createCart: vi.fn(async () => cart('cart_new')),
            addLineItem: vi.fn()
                .mockResolvedValueOnce(cart('cart_new', [line({ quantity: 2 })]))
                .mockRejectedValueOnce(new StoreError('STORE_UNAVAILABLE', 'down', 503)),
            getCart: vi.fn(),
        };
        renderWith(api);
        let ok;
        await act(async () => {
            ok = await handle.addItems([
                { productId: 1, variantId: 2, quantity: 2 },
                { productId: 3, variantId: 4, quantity: 1 },
            ]);
        });
        expect(ok).toBe(false);
        expect(handle.error).toMatch(/não respondeu/);
        // The first line is in the Nuvemshop cart: the bag must say so, not stay empty.
        expect(handle.count).toBe(2);
        expect(readStoredCartId()).toBe('cart_new');
    });

    it('shows an honest error when the store is down', async () => {
        const api = {
            createCart: vi.fn(async () => { throw new StoreError('STORE_UNAVAILABLE', 'down', 503); }),
            getCart: vi.fn(),
        };
        renderWith(api);
        let ok;
        await act(async () => { ok = await handle.addItems([{ productId: 1, variantId: 2, quantity: 1 }]); });
        expect(ok).toBe(false);
        expect(handle.error).toMatch(/não respondeu/);
        expect(handle.count).toBe(0);
    });

    it('refuses checkout when a revalidated line ran out of stock', async () => {
        localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ id: 'cart_1' }));
        const api = {
            getCart: vi.fn()
                .mockResolvedValueOnce(cart('cart_1', [line()]))
                .mockResolvedValueOnce(cart('cart_1', [line({ status: 'out_of_stock', availableQuantity: 0 })])),
            createCheckout: vi.fn(),
        };
        renderWith(api);
        await waitFor(() => expect(handle.count).toBe(1));
        await act(async () => { await expect(handle.checkout()).rejects.toMatchObject({ code: 'BLOCKED' }); });
        expect(api.createCheckout).not.toHaveBeenCalled();
        expect(handle.error).toMatch(/estoque/);
    });

    it('returns the API checkout URL when the cart is sound', async () => {
        localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ id: 'cart_1' }));
        const api = {
            getCart: vi.fn(async () => cart('cart_1', [line()])),
            createCheckout: vi.fn(async () => 'https://loja.fleekauthority.com/checkout/v3/proxy/1/x'),
        };
        renderWith(api);
        await waitFor(() => expect(handle.count).toBe(1));
        let result;
        await act(async () => { result = await handle.checkout(); });
        expect(result.url).toBe('https://loja.fleekauthority.com/checkout/v3/proxy/1/x');
    });

    it('ignores a tampered stored id', () => {
        localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ id: '../../etc' }));
        expect(readStoredCartId()).toBeNull();
        localStorage.setItem(CART_STORAGE_KEY, 'not json');
        expect(readStoredCartId()).toBeNull();
    });
});
