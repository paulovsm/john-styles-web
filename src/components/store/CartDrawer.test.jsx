import React, { useEffect } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CartDrawer from './CartDrawer';
import { CART_STORAGE_KEY, StoreCartProvider, useStoreCart } from '../../storefront/StoreCartContext';

const cart = {
    id: 'cart_1',
    currency: 'BRL',
    totalQuantity: 1,
    subtotal: 139.9,
    discount: 0,
    total: 139.9,
    lines: [{
        id: 'l1', productId: 1, variantId: 2, name: 'Camiseta', options: ['Preto', 'M'], image: null,
        quantity: 1, unitPrice: 139.9, total: 139.9, status: 'available', availableQuantity: 3,
        canRemove: true, canUpdateQuantity: true,
    }],
};

let store;
function Opener() {
    const value = useStoreCart();
    useEffect(() => { store = value; });
    return null;
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('CartDrawer', () => {
    it('re-enables checkout when the page comes back from the back/forward cache', async () => {
        localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ id: 'cart_1' }));
        const api = {
            getCart: vi.fn(async () => cart),
            createCheckout: vi.fn(async () => 'https://loja.fleekauthority.com/checkout/v3/proxy/1/x'),
        };
        // jsdom does not navigate; it only reports "not implemented".
        vi.spyOn(console, 'error').mockImplementation(() => {});
        render(
            <MemoryRouter>
                <StoreCartProvider api={api}>
                    <Opener />
                    <CartDrawer />
                </StoreCartProvider>
            </MemoryRouter>,
        );
        await waitFor(() => expect(store.count).toBe(1));
        act(() => store.open());

        await userEvent.click(screen.getByRole('button', { name: 'Finalizar compra' }));
        await waitFor(() => expect(api.createCheckout).toHaveBeenCalled());
        expect(screen.getByRole('button', { name: 'Abrindo checkout…' })).toBeDisabled();

        const calls = api.getCart.mock.calls.length;
        act(() => { window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true })); });
        await waitFor(() => expect(screen.getByRole('button', { name: 'Finalizar compra' })).toBeEnabled());
        expect(api.getCart.mock.calls.length).toBeGreaterThan(calls);
    });
});
