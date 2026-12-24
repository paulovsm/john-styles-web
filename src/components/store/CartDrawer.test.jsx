import React, { useEffect } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CartDrawer from './CartDrawer';
import { CART_STORAGE_KEY, StoreCartProvider, useStoreCart } from '../../storefront/StoreCartContext';
import { StoreError, clearCatalogCache } from '../../storefront/storeApi';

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

const CHECKOUT = 'https://loja.fleekauthority.com/checkout/v3/proxy/1/x';

beforeEach(() => {
    localStorage.clear();
    clearCatalogCache();
    // The drawer reads the catalog for the photo of each color; without it, the bag still works.
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 503, headers: { get: () => null }, json: async () => ({}) })));
});
afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

function renderBag(api, stored = { id: 'cart_1' }) {
    if (stored) localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(stored));
    render(
        <MemoryRouter>
            <StoreCartProvider api={api}>
                <Opener />
                <CartDrawer />
            </StoreCartProvider>
        </MemoryRouter>,
    );
}

describe('CartDrawer', () => {
    it('releases the checkout button when the page comes back from the back/forward cache', async () => {
        const api = { getCart: vi.fn(async () => cart), createCheckout: vi.fn(async () => CHECKOUT) };
        // jsdom does not navigate; it only reports "not implemented".
        vi.spyOn(console, 'error').mockImplementation(() => {});
        renderBag(api);
        await waitFor(() => expect(store.count).toBe(1));
        act(() => store.open());

        await userEvent.click(screen.getByRole('button', { name: 'Finalizar compra' }));
        await waitFor(() => expect(api.createCheckout).toHaveBeenCalled());
        expect(screen.getByRole('button', { name: 'Abrindo checkout…' })).toHaveAttribute('aria-disabled', 'true');

        const calls = api.getCart.mock.calls.length;
        act(() => { window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true })); });
        const button = await screen.findByRole('button', { name: 'Finalizar compra' });
        await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'));
        expect(api.getCart.mock.calls.length).toBeGreaterThan(calls);
    });

    it('names the piece on every control, keeps the focus on "+" and returns it to the bag after a removal', async () => {
        let current = cart;
        const api = {
            getCart: async () => current,
            updateLineItem: vi.fn(async (_, __, quantity) => {
                current = { ...cart, lines: [{ ...cart.lines[0], quantity }] };
                return current;
            }),
            removeLineItem: vi.fn(async () => ({ ...cart, totalQuantity: 0, lines: [] })),
        };
        renderBag(api);
        await waitFor(() => expect(store.count).toBe(1));
        act(() => store.open());

        const amount = screen.getByRole('group', { name: 'Quantidade de Camiseta, Preto, M' });
        const more = within(amount).getByRole('button', { name: 'Aumentar quantidade' });
        await userEvent.click(more);
        await waitFor(() => expect(within(amount).getByText('2')).toBeInTheDocument());
        expect(more).toHaveFocus();

        await userEvent.click(screen.getByRole('button', { name: 'Remover Camiseta, Preto, M' }));
        expect(await screen.findByText('Camiseta, Preto, M saiu da sacola.')).toHaveAttribute('role', 'status');
        expect(screen.getByRole('dialog', { name: 'Sacola' })).toHaveFocus();
        expect(screen.getByText('Sua sacola está vazia.')).toBeInTheDocument();
    });

    it('offers the way back to a payment in progress, or another bag', async () => {
        const api = { getCart: async () => { throw new StoreError('CART_LOCKED', 'locked'); } };
        renderBag(api, { id: 'cart_1', checkoutUrl: CHECKOUT });
        await waitFor(() => expect(store.paying).toBeTruthy());
        act(() => store.open());

        expect(screen.getByText('Você tem um pagamento em andamento.')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Voltar ao pagamento' })).toHaveAttribute('href', CHECKOUT);
        expect(screen.queryByText('Sua sacola está vazia.')).not.toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: 'Começar outra sacola' }));
        expect(await screen.findByText('Sua sacola está vazia.')).toBeInTheDocument();
    });

    it('does not call the bag empty when it could not be read', async () => {
        let down = true;
        const api = {
            getCart: async () => {
                if (down) throw new StoreError('NETWORK', 'down');
                return cart;
            },
        };
        renderBag(api);
        await waitFor(() => expect(store.status).toBe('error'));
        act(() => store.open());
        expect(screen.getByRole('alert')).toHaveTextContent('Sem conexão com a loja.');
        expect(screen.queryByText('Sua sacola está vazia.')).not.toBeInTheDocument();

        down = false;
        await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
        expect(await screen.findByRole('list', { name: 'Peças na sacola' })).toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
});
