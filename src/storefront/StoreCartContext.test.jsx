import React, { useEffect } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CART_STORAGE_KEY, StoreCartProvider, readStoredCart, useStoreCart } from './StoreCartContext';
import { createFakeStorefront } from './__fixtures__/fakeStorefront';

const EGYPTIAN_NAVY_M = { productId: 212447909, variantId: 923535399, quantity: 1, stock: 3 };
const MODAL_NAVY_M = { productId: 234304597, variantId: 1029647678, quantity: 1, stock: 1 };
const { variantId: EGYPTIAN } = EGYPTIAN_NAVY_M;
const { variantId: MODAL } = MODAL_NAVY_M;

let shop;
const tabs = {};

function Probe({ name }) {
    const value = useStoreCart();
    useEffect(() => { tabs[name] = value; });
    return <p data-testid={`count-${name}`}>{value.count}</p>;
}

/** Each call is one browser tab: they share the storage and the API, not the memory. */
async function openTab(name = 'a') {
    render(<StoreCartProvider><Probe name={name} /></StoreCartProvider>);
    await waitFor(() => expect(tabs[name].status).toBe('ready'));
    return tabs[name];
}
const add = async (items, options, name = 'a') => {
    let result;
    await act(async () => { result = await tabs[name].addItems([items].flat(), options); });
    return result;
};
const count = (name = 'a') => screen.getByTestId(`count-${name}`);
const showTab = () => act(async () => { document.dispatchEvent(new Event('visibilitychange')); });

beforeEach(() => {
    localStorage.clear();
    shop = createFakeStorefront();
    vi.stubGlobal('fetch', vi.fn(shop.fetch));
});
afterEach(() => vi.unstubAllGlobals());

describe('adding pieces', () => {
    it('creates a cart on the first piece, persists only its id and opens the bag', async () => {
        await openTab();
        expect(await add(EGYPTIAN_NAVY_M, { label: 'Camiseta M' })).toEqual({ status: 'added' });
        expect(count()).toHaveTextContent('1');
        expect(JSON.parse(localStorage.getItem(CART_STORAGE_KEY))).toEqual({ id: 'cart_1' });
        expect(tabs.a.isOpen).toBe(true);
        expect(tabs.a.announcement).toBe('Camiseta M na sacola.');
    });

    it('two taps on "add" put two units in the bag: the API sets, it does not add', async () => {
        await openTab();
        await add(EGYPTIAN_NAVY_M);
        await add(EGYPTIAN_NAVY_M);
        expect(shop.contents()).toEqual({ [EGYPTIAN]: 2 });
        expect(shop.writes()).toEqual([[EGYPTIAN, 1], [EGYPTIAN, 2]]);
        expect(count()).toHaveTextContent('2');
    });

    it('two taps fired at once still count both and create one cart', async () => {
        await openTab();
        await act(async () => { await Promise.all([tabs.a.addItems([EGYPTIAN_NAVY_M]), tabs.a.addItems([EGYPTIAN_NAVY_M])]); });
        expect(shop.contents()).toEqual({ [EGYPTIAN]: 2 });
        expect(shop.carts.size).toBe(1);
    });

    it('never goes above the real stock, and says there was nothing to add', async () => {
        await openTab();
        await add(MODAL_NAVY_M);
        expect(await add(MODAL_NAVY_M)).toEqual({ status: 'already' });
        expect(shop.contents()).toEqual({ [MODAL]: 1 });
    });

    it('completing the week never takes pieces out of the bag nor buys it twice', async () => {
        await openTab();
        await add({ ...EGYPTIAN_NAVY_M, quantity: 3 });
        const week = [{ ...EGYPTIAN_NAVY_M, quantity: 1 }, MODAL_NAVY_M];
        expect(await add(week, { intent: 'complete' })).toEqual({ status: 'added' });
        expect(shop.contents()).toEqual({ [EGYPTIAN]: 3, [MODAL]: 1 });
        expect(await add(week, { intent: 'complete' })).toEqual({ status: 'already' });
    });

    it('retries a write that was saved but answered 504, without doubling it', async () => {
        await openTab();
        await add(EGYPTIAN_NAVY_M);
        shop.failNext({ status: 504, afterWriting: true });
        expect(await add(EGYPTIAN_NAVY_M)).toEqual({ status: 'added' });
        expect(shop.contents()).toEqual({ [EGYPTIAN]: 2 });
    });
});

describe('when adding fails', () => {
    it('tells the caller, and leaves no error waiting inside the bag', async () => {
        await openTab();
        shop.failNext('network', 'network');
        expect(await add(EGYPTIAN_NAVY_M)).toEqual({
            status: 'failed',
            message: 'Sem conexão com a loja. Verifique a internet e tente de novo.',
        });
        expect(tabs.a).toMatchObject({ isOpen: false, error: '', busy: false });
        expect(await add(EGYPTIAN_NAVY_M)).toEqual({ status: 'added' });
    });

    it('does not wait for a long rate limit in silence', async () => {
        await openTab();
        shop.failNext({ status: 429, code: 'rate_limit_exceeded', headers: { 'Retry-After': '40' } });
        expect(await add(EGYPTIAN_NAVY_M)).toMatchObject({ status: 'failed' });
    });

    it('opens the bag with what went in when a later piece fails', async () => {
        await openTab();
        await add(EGYPTIAN_NAVY_M);
        act(() => tabs.a.close());
        // First write of the pair passes; the second one fails twice.
        const original = fetch.getMockImplementation();
        let writes = 0;
        fetch.mockImplementation((url, init) => {
            if (init?.method === 'POST' && url.endsWith('/line-items')) {
                writes += 1;
                if (writes > 1) return Promise.reject(new TypeError('offline'));
            }
            return original(url, init);
        });
        expect(await add([EGYPTIAN_NAVY_M, MODAL_NAVY_M])).toMatchObject({ status: 'partial' });
        expect(tabs.a.isOpen).toBe(true);
        expect(tabs.a.error).toMatch(/^Nem todas as peças entraram na sacola\./);
        expect(count()).toHaveTextContent('2');
        expect(shop.contents()).toEqual({ [EGYPTIAN]: 2 });
    });

    it('says so when the piece left the store', async () => {
        await openTab();
        expect(await add({ ...EGYPTIAN_NAVY_M, variantId: 1 })).toEqual({
            status: 'failed', message: 'Esta peça não está mais à venda na loja.',
        });
    });
});

describe('two tabs', () => {
    it('share one cart, and coming back to a tab shows what the other one did', async () => {
        await openTab('a');
        await openTab('b');
        await add(EGYPTIAN_NAVY_M, {}, 'a');
        await add(MODAL_NAVY_M, {}, 'b');
        expect(shop.carts.size).toBe(1);
        expect(shop.contents()).toEqual({ [EGYPTIAN]: 1, [MODAL]: 1 });

        await showTab();
        expect(count('a')).toHaveTextContent('2');
    });

    it('an outdated tab never lowers what the other one put in', async () => {
        await openTab('a');
        await add(EGYPTIAN_NAVY_M, {}, 'a');
        await openTab('b');
        await add(EGYPTIAN_NAVY_M, {}, 'a');
        await showTab();
        await add(EGYPTIAN_NAVY_M, {}, 'b');
        expect(shop.contents()).toEqual({ [EGYPTIAN]: 3 });
    });
});

describe('a bag from before', () => {
    const storeBag = (extra = {}) => {
        shop.carts.set('cart_old', { id: 'cart_old', state: 'open', lines: [{ id: 'l1', variantId: EGYPTIAN, quantity: 2 }] });
        localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ id: 'cart_old', ...extra }));
        return shop.carts.get('cart_old');
    };

    it('is read again from the API when the store opens', async () => {
        storeBag();
        await openTab();
        expect(count()).toHaveTextContent('2');
    });

    it('that expired is forgotten instead of shown as a ghost', async () => {
        storeBag().state = 'ordered';
        await openTab();
        expect(tabs.a.notice.text).toMatch(/expirou/);
        expect(localStorage.getItem(CART_STORAGE_KEY)).toBeNull();
        expect(count()).toHaveTextContent('0');
    });

    it('that went to checkout does not suggest buying again: it may have been paid', async () => {
        storeBag({ checkoutUrl: 'https://loja.fleekauthority.com/checkout/v3/proxy/1/x' }).state = 'ordered';
        await openTab();
        expect(tabs.a.notice.text).toMatch(/^Sua sacola anterior foi encerrada\. Se você concluiu a compra, seu pedido não muda\./);
    });

    it('that expired is replaced when adding, and the notice says so', async () => {
        const old = storeBag();
        await openTab();
        old.state = 'ordered';
        expect(await add(MODAL_NAVY_M)).toEqual({ status: 'added' });
        expect(shop.contents('cart_1')).toEqual({ [MODAL]: 1 });
        expect(readStoredCart().id).toBe('cart_1');
        expect(tabs.a.notice.text).toMatch(/foi encerrada\. Esta é uma nova/);
    });

    it('in payment offers the way back, and stays untouched when a new one starts', async () => {
        const checkoutUrl = 'https://loja.fleekauthority.com/checkout/v3/proxy/1/x';
        const old = storeBag({ checkoutUrl });
        old.state = 'locked';
        await openTab();
        expect(tabs.a.paying).toEqual({ checkoutUrl });
        expect(readStoredCart().id).toBe('cart_old');

        expect(await add(MODAL_NAVY_M)).toEqual({ status: 'added' });
        expect(tabs.a.notice).toMatchObject({ text: expect.stringMatching(/está em pagamento/), checkoutUrl });
        expect(tabs.a.paying).toBeNull();
        expect(shop.contents('cart_1')).toEqual({ [MODAL]: 1 });
        expect(old.lines).toHaveLength(1);
    });

    it('in payment can be left behind for an empty bag', async () => {
        storeBag().state = 'locked';
        await openTab();
        await act(async () => { await tabs.a.startNewBag(); });
        expect(tabs.a.paying).toBeNull();
        expect(localStorage.getItem(CART_STORAGE_KEY)).toBeNull();
    });

    it('shows an honest error, and no made-up count, when the API is down', async () => {
        storeBag();
        shop.failNext(503, 503);
        render(<StoreCartProvider><Probe name="a" /></StoreCartProvider>);
        await waitFor(() => expect(tabs.a.status).toBe('error'), { timeout: 3000 });
        expect(tabs.a.error).toMatch(/não respondeu/);
        expect(count()).toHaveTextContent('0');
        // The bag is still there, and is read again before anything is added to it.
        await add(EGYPTIAN_NAVY_M);
        expect(shop.contents('cart_old')).toEqual({ [EGYPTIAN]: 3 });
    });

    it('ignores a tampered entry', () => {
        localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ id: '../../etc' }));
        expect(readStoredCart()).toBeNull();
        localStorage.setItem(CART_STORAGE_KEY, 'not json');
        expect(readStoredCart()).toBeNull();
        localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ id: 'cart_1', checkoutUrl: 'javascript:alert(1)' }));
        expect(readStoredCart()).toEqual({ id: 'cart_1', checkoutUrl: null });
    });

    it('survives a browser that refuses storage altogether', () => {
        const refused = { getItem: () => { throw new Error('SecurityError'); } };
        expect(readStoredCart(refused)).toBeNull();
    });
});

describe('checkout', () => {
    it('refuses to leave when a line ran out of stock meanwhile', async () => {
        await openTab();
        await add(EGYPTIAN_NAVY_M);
        shop.products[0].variants.find((variant) => variant.id === EGYPTIAN).stock = 0;
        await act(async () => { await expect(tabs.a.checkout()).rejects.toMatchObject({ code: 'BLOCKED' }); });
        expect(shop.calls.some((call) => call.url.endsWith('/checkout'))).toBe(false);
        expect(tabs.a.error).toMatch(/estoque/);
    });

    it('returns the address the API gave and remembers it for later', async () => {
        await openTab();
        await add(EGYPTIAN_NAVY_M);
        let result;
        await act(async () => { result = await tabs.a.checkout(); });
        expect(result.url).toBe('https://loja.fleekauthority.com/checkout/v3/proxy/cart_1/abc');
        expect(readStoredCart()).toEqual({ id: 'cart_1', checkoutUrl: result.url });
    });
});

describe('changing a line', () => {
    it('one already removed in another tab just shows the bag as it is', async () => {
        await openTab();
        await add([EGYPTIAN_NAVY_M, MODAL_NAVY_M]);
        const [first] = tabs.a.cart.lines;
        shop.carts.get('cart_1').lines.shift();
        await act(async () => { await tabs.a.setQuantity(first.id, 2); });
        expect(tabs.a.error).toBe('');
        expect(count()).toHaveTextContent('1');
    });

    it('zero removes it', async () => {
        await openTab();
        await add(EGYPTIAN_NAVY_M);
        await act(async () => { await tabs.a.setQuantity(tabs.a.cart.lines[0].id, 0); });
        expect(shop.contents()).toEqual({});
    });
});
