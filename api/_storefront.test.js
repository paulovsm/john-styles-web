import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    FRESH_MS,
    RETRY_AFTER_MS,
    STALE_IF_ERROR_MS,
    clearStorefrontCache,
    getProduct,
    getProducts,
    isValidProductKey,
    loadProducts,
} from './_storefront.js';
import storeHandler from './store.js';
import { rawEgyptian, rawModal, rawPolo } from '../src/storefront/__fixtures__/storefront.js';

const jsonResponse = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const catalog = (...data) => async () => jsonResponse({ data, pagination: { page: 1, total_pages: 1 } });
const down = async () => jsonResponse({}, 502);

beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
    clearStorefrontCache();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('loadProducts', () => {
    it('normalizes and orders the catalog (known products first)', async () => {
        const fetchImpl = vi.fn(catalog(rawPolo, rawModal, rawEgyptian));
        const products = await loadProducts({ fetchImpl });
        expect(products.map((product) => product.id)).toEqual([212447909, 234304597, 234301903]);
        expect(fetchImpl.mock.calls[0][0]).toMatch(/\/products\?fields=id,name,handle.*&page=1$/);
    });

    it('follows pagination', async () => {
        const fetchImpl = vi.fn()
            .mockResolvedValueOnce(jsonResponse({ data: [rawModal], pagination: { total_pages: 2 } }))
            .mockResolvedValueOnce(jsonResponse({ data: [rawPolo], pagination: { total_pages: 2 } }));
        expect(await loadProducts({ fetchImpl })).toHaveLength(2);
        expect(fetchImpl).toHaveBeenCalledTimes(2);
    });

    it('turns API failures and timeouts into STORE_UNAVAILABLE', async () => {
        await expect(loadProducts({ fetchImpl: down })).rejects.toMatchObject({ code: 'STORE_UNAVAILABLE', status: 503 });
        await expect(loadProducts({ fetchImpl: async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); } }))
            .rejects.toMatchObject({ code: 'STORE_UNAVAILABLE', message: expect.stringMatching(/timed out/) });
    });

    it('gives up on a silent API instead of holding the visitor', async () => {
        const hangs = (_url, { signal }) => new Promise((_, reject) => {
            signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
        });
        await expect(loadProducts({ fetchImpl: hangs, timeoutMs: 5 })).rejects.toMatchObject({ code: 'STORE_UNAVAILABLE' });
    });

    it('does not read an answer without a list as an empty store', async () => {
        await expect(loadProducts({ fetchImpl: async () => jsonResponse({}) })).rejects.toMatchObject({ code: 'STORE_UNAVAILABLE' });
        expect(await loadProducts({ fetchImpl: catalog() })).toEqual([]);
    });

    it('leaves out only the product it cannot read', async () => {
        const broken = { ...rawModal, get variants() { throw new Error('strange data'); } };
        const products = await loadProducts({ fetchImpl: catalog(broken, rawPolo) });
        expect(products.map((product) => product.id)).toEqual([rawPolo.id]);
        await expect(loadProducts({ fetchImpl: catalog(broken) })).rejects.toMatchObject({ code: 'STORE_UNAVAILABLE' });
    });
});

describe('getProducts (one copy in memory, never invented)', () => {
    it('serves a fresh answer from memory', async () => {
        const fetchImpl = vi.fn(catalog(rawModal));
        await getProducts({ fetchImpl, now: 0 });
        expect((await getProducts({ fetchImpl, now: FRESH_MS - 1 })).stale).toBe(false);
        expect(fetchImpl).toHaveBeenCalledTimes(1);
        await getProducts({ fetchImpl, now: FRESH_MS });
        expect(fetchImpl).toHaveBeenCalledTimes(2);
    });

    it('asks once for everyone who arrives together', async () => {
        const fetchImpl = vi.fn(catalog(rawModal));
        await Promise.all(Array.from({ length: 20 }, () => getProducts({ fetchImpl, now: 0 })));
        expect(fetchImpl).toHaveBeenCalledTimes(1);
    });

    it('bridges a failure with the last real answer, flagged stale, for ten minutes', async () => {
        await getProducts({ fetchImpl: catalog(rawModal), now: 0 });
        const bridged = await getProducts({ fetchImpl: down, now: FRESH_MS });
        expect(bridged.stale).toBe(true);
        expect(bridged.value[0].id).toBe(rawModal.id);
        await expect(getProducts({ fetchImpl: down, now: STALE_IF_ERROR_MS })).rejects.toMatchObject({ code: 'STORE_UNAVAILABLE' });
    });

    it('makes nobody wait for an API that has just failed, and tries again after a while', async () => {
        const fetchImpl = vi.fn(down);
        await expect(getProducts({ fetchImpl, now: 0 })).rejects.toMatchObject({ code: 'STORE_UNAVAILABLE' });
        await expect(getProducts({ fetchImpl, now: RETRY_AFTER_MS - 1 })).rejects.toMatchObject({ code: 'STORE_UNAVAILABLE' });
        expect(fetchImpl).toHaveBeenCalledTimes(1);
        expect((await getProducts({ fetchImpl: catalog(rawModal), now: RETRY_AFTER_MS })).stale).toBe(false);
    });
});

describe('getProduct', () => {
    it('finds a product by handle or id in the list, with no request of its own', async () => {
        const fetchImpl = vi.fn(catalog(rawModal, rawPolo));
        expect((await getProduct('camiseta-tech-modal-trabalho', { fetchImpl })).value.id).toBe(rawModal.id);
        expect((await getProduct('Camiseta-Tech-Modal-Trabalho', { fetchImpl })).value.id).toBe(rawModal.id);
        expect((await getProduct(String(rawPolo.id), { fetchImpl })).value.id).toBe(rawPolo.id);
        expect(fetchImpl).toHaveBeenCalledTimes(1);
    });

    it('answers invented addresses without asking the API again', async () => {
        const fetchImpl = vi.fn(catalog(rawModal));
        for (const handle of ['nao-existe', 'outra', 'mais-uma']) {
            await expect(getProduct(handle, { fetchImpl })).rejects.toMatchObject({ code: 'NOT_FOUND', status: 404 });
        }
        expect(fetchImpl).toHaveBeenCalledTimes(1);
    });

    it('rejects what is not a slug before any request', async () => {
        const fetchImpl = vi.fn();
        await expect(getProduct('../carts', { fetchImpl })).rejects.toMatchObject({ code: 'INVALID_INPUT', status: 400 });
        expect(fetchImpl).not.toHaveBeenCalled();
        expect(isValidProductKey('camiseta-tech-modal-trabalho')).toBe(true);
        expect(isValidProductKey('234304597')).toBe(true);
        expect(isValidProductKey('a/b')).toBe(false);
    });

    it('does not find an unpublished product', async () => {
        await expect(getProduct(rawModal.handle, { fetchImpl: catalog({ ...rawModal, published: false }, rawPolo) }))
            .rejects.toMatchObject({ code: 'NOT_FOUND' });
    });
});

describe('GET /api/store', () => {
    const run = async (query, method = 'GET') => {
        const res = {
            headers: {},
            setHeader(key, value) { this.headers[key] = value; },
            status(code) { this.code = code; return this; },
            json(body) { this.body = body; return this; },
        };
        await storeHandler({ method, query }, res);
        return res;
    };

    it('answers the catalog with CDN cache headers, and stays out of search results', async () => {
        vi.stubGlobal('fetch', vi.fn(catalog(rawModal)));
        const res = await run({ op: 'products' });
        expect(res.code).toBe(200);
        expect(res.body.data[0].handle).toBe('camiseta-tech-modal-trabalho');
        expect(res.headers['Cache-Control']).toMatch(/s-maxage=60/);
        expect(res.headers['X-Robots-Tag']).toBe('noindex');
    });

    it('answers 503 without any data when the Storefront API is down', async () => {
        vi.stubGlobal('fetch', vi.fn(down));
        const res = await run({ op: 'products' });
        expect(res.code).toBe(503);
        expect(res.body).toEqual({ error: { code: 'STORE_UNAVAILABLE', message: expect.any(String) } });
        expect(res.headers).toMatchObject({ 'Cache-Control': 'no-store', 'Retry-After': '15' });
    });

    it('accepts only known operations and GET', async () => {
        expect((await run({ op: 'carts' })).code).toBe(400);
        expect((await run({ op: 'product', handle: '../x' })).code).toBe(400);
        expect((await run({ op: 'products' }, 'POST')).code).toBe(405);
    });

    it('maps a missing product to 404', async () => {
        vi.stubGlobal('fetch', vi.fn(catalog(rawModal)));
        expect((await run({ op: 'product', handle: 'nao-existe' })).code).toBe(404);
    });
});
