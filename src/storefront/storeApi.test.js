import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    addLineItem,
    clearCatalogCache,
    createCheckout,
    fetchProducts,
    fetchShippingOptions,
    getCart,
    normalizeZip,
    updateLineItem,
} from './storeApi';
import { STOREFRONT_BASE_URL } from './catalog';

const response = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

afterEach(() => {
    clearCatalogCache();
});

describe('catalog through /api/store', () => {
    it('unwraps data and memoizes success', async () => {
        const fetchImpl = vi.fn(async () => response({ data: [{ id: 1 }], stale: false }));
        expect(await fetchProducts({ fetchImpl })).toEqual([{ id: 1 }]);
        await fetchProducts({ fetchImpl });
        expect(fetchImpl).toHaveBeenCalledTimes(1);
        expect(fetchImpl.mock.calls[0][0]).toBe('/api/store?op=products');
    });

    it('does not memoize failures, so retry really retries', async () => {
        const fetchImpl = vi.fn()
            .mockResolvedValueOnce(response({ error: { code: 'STORE_UNAVAILABLE' } }, 503))
            .mockResolvedValueOnce(response({ data: [] }));
        await expect(fetchProducts({ fetchImpl })).rejects.toMatchObject({ code: 'STORE_UNAVAILABLE', status: 503 });
        await Promise.resolve();
        expect(await fetchProducts({ fetchImpl })).toEqual([]);
    });

    it('reports a network failure as NETWORK', async () => {
        await expect(fetchProducts({ fetchImpl: async () => { throw new TypeError('Failed to fetch'); } }))
            .rejects.toMatchObject({ code: 'NETWORK' });
    });
});

describe('cart calls go straight to the Storefront API', () => {
    const cartBody = { cart: { id: 'cart_1', total_quantity: 1, cost: { subtotal: '139.90', total: '139.90' }, line_items: [] } };

    it('adds a line with the documented body', async () => {
        const fetchImpl = vi.fn(async () => response(cartBody));
        const cart = await addLineItem('cart_1', { productId: 1, variantId: 2, quantity: 1 }, { fetchImpl });
        const [url, init] = fetchImpl.mock.calls[0];
        expect(url).toBe(`${STOREFRONT_BASE_URL}/carts/cart_1/line-items`);
        expect(init.method).toBe('POST');
        expect(JSON.parse(init.body)).toEqual({ product_id: 1, variant_id: 2, quantity: 1 });
        expect(cart.id).toBe('cart_1');
    });

    it('updates quantity with PATCH', async () => {
        const fetchImpl = vi.fn(async () => response(cartBody));
        await updateLineItem('cart_1', 'line 1', 2, { fetchImpl });
        expect(fetchImpl.mock.calls[0][0]).toBe(`${STOREFRONT_BASE_URL}/carts/cart_1/line-items/line%201`);
        expect(fetchImpl.mock.calls[0][1].method).toBe('PATCH');
    });

    it('maps cart_not_found to CART_NOT_FOUND', async () => {
        const fetchImpl = async () => response({ error: { code: 'cart_not_found', message: 'The Cart does not exist.' } }, 404);
        await expect(getCart('cart_x', { fetchImpl })).rejects.toMatchObject({ code: 'CART_NOT_FOUND', status: 404 });
    });

    it('only accepts an https checkout URL from the API', async () => {
        const ok = async () => response({ checkout_url: 'https://loja.fleekauthority.com/checkout/v3/proxy/1/abc' });
        expect(await createCheckout('cart_1', { fetchImpl: ok })).toBe('https://loja.fleekauthority.com/checkout/v3/proxy/1/abc');
        await expect(createCheckout('cart_1', { fetchImpl: async () => response({ checkout_url: 'javascript:alert(1)' }) }))
            .rejects.toMatchObject({ code: 'STORE_UNAVAILABLE' });
        await expect(createCheckout('cart_1', { fetchImpl: async () => response({}) })).rejects.toBeTruthy();
    });
});

describe('shipping', () => {
    it('validates the CEP locally', async () => {
        const fetchImpl = vi.fn();
        await expect(fetchShippingOptions({ variantId: 1, zipCode: '123' }, { fetchImpl })).rejects.toMatchObject({ code: 'INVALID_ZIP' });
        expect(fetchImpl).not.toHaveBeenCalled();
        expect(normalizeZip('01310-100')).toBe('01310100');
    });

    it('returns real options sorted by price', async () => {
        const fetchImpl = vi.fn(async () => response({
            shipping_options: [
                { code: 'sedex', name: 'SEDEX', price: '9.58', date: 'Chega em 23/12', days_until: { working_start: 3, working_end: 3 } },
                { code: 'free', name: 'Frete grátis SP', price: '0.00', date: 'Chega entre 21/12 e 23/12' },
            ],
        }));
        const options = await fetchShippingOptions({ variantId: 923535399, quantity: 1, zipCode: '01310-100' }, { fetchImpl });
        expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({ variant_id: 923535399, quantity: 1, zip_code: '01310100' });
        expect(options.map((option) => [option.code, option.price])).toEqual([['free', 0], ['sedex', 9.58]]);
    });

    it('maps invalid_zip_code from the API', async () => {
        const fetchImpl = async () => response({ error: { code: 'invalid_zip_code' } }, 422);
        await expect(fetchShippingOptions({ variantId: 1, zipCode: '00000000' }, { fetchImpl })).rejects.toMatchObject({ code: 'INVALID_ZIP' });
    });
});
