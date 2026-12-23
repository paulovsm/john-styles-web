import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
    FRESH_MS,
    STALE_IF_ERROR_MS,
    cached,
    clearStorefrontCache,
    isValidProductKey,
    loadProduct,
    loadProducts,
} from './_storefront.js';
import storeHandler from './store.js';
import { injectHead } from './store-page.js';
import { rawEgyptian, rawModal, rawPolo } from '../src/storefront/__fixtures__/storefront.js';
import { STORE_ROBOTS, productPageMeta } from '../src/storefront/seo.js';
import { normalizeProduct } from '../src/storefront/catalog.js';

const jsonResponse = (body, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

afterEach(() => {
    clearStorefrontCache();
    vi.unstubAllGlobals();
});

describe('loadProducts', () => {
    it('normalizes and orders the catalog (known products first)', async () => {
        const fetchImpl = vi.fn(async () => jsonResponse({
            data: [rawPolo, rawModal, rawEgyptian],
            pagination: { page: 1, total_pages: 1 },
        }));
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
        await expect(loadProducts({ fetchImpl: async () => jsonResponse({}, 500) }))
            .rejects.toMatchObject({ code: 'STORE_UNAVAILABLE', status: 503 });
        await expect(loadProducts({ fetchImpl: async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); } }))
            .rejects.toMatchObject({ code: 'STORE_UNAVAILABLE' });
    });
});

describe('loadProduct', () => {
    it('rejects handles that are not slugs before fetching', async () => {
        const fetchImpl = vi.fn();
        await expect(loadProduct('../carts', { fetchImpl })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
        expect(fetchImpl).not.toHaveBeenCalled();
        expect(isValidProductKey('camiseta-tech-modal-trabalho')).toBe(true);
        expect(isValidProductKey('234304597')).toBe(true);
        expect(isValidProductKey('a/b')).toBe(false);
    });

    it('maps 404 and unpublished products to NOT_FOUND', async () => {
        await expect(loadProduct('x', { fetchImpl: async () => jsonResponse({}, 404) })).rejects.toMatchObject({ code: 'NOT_FOUND' });
        await expect(loadProduct('x', { fetchImpl: async () => jsonResponse({ ...rawModal, published: false }) }))
            .rejects.toMatchObject({ code: 'NOT_FOUND' });
    });
});

describe('cached (fresh, stale-if-error, never invented)', () => {
    it('serves fresh values from memory', async () => {
        const load = vi.fn().mockResolvedValue('v1');
        await cached('k', load, { now: 0 });
        await cached('k', load, { now: FRESH_MS - 1 });
        expect(load).toHaveBeenCalledTimes(1);
    });

    it('bridges a failed refetch with the last real answer, flagged stale', async () => {
        await cached('k', async () => 'real', { now: 0 });
        const result = await cached('k', async () => { throw Object.assign(new Error('down'), { code: 'STORE_UNAVAILABLE' }); }, { now: FRESH_MS + 1 });
        expect(result).toEqual({ value: 'real', stale: true });
    });

    it('gives up after the stale window, and with nothing cached', async () => {
        const fail = async () => { throw Object.assign(new Error('down'), { code: 'STORE_UNAVAILABLE' }); };
        await cached('k', async () => 'real', { now: 0 });
        await expect(cached('k', fail, { now: STALE_IF_ERROR_MS + 1 })).rejects.toMatchObject({ code: 'STORE_UNAVAILABLE' });
        await expect(cached('other', fail, { now: 0 })).rejects.toMatchObject({ code: 'STORE_UNAVAILABLE' });
    });

    it('does not bridge a not-found with stale data', async () => {
        await cached('k', async () => 'real', { now: 0 });
        await expect(cached('k', async () => { throw Object.assign(new Error('gone'), { code: 'NOT_FOUND' }); }, { now: FRESH_MS + 1 }))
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

    it('answers the catalog with CDN cache headers', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ data: [rawModal], pagination: { total_pages: 1 } })));
        const res = await run({ op: 'products' });
        expect(res.code).toBe(200);
        expect(res.body.data[0].handle).toBe('camiseta-tech-modal-trabalho');
        expect(res.headers['Cache-Control']).toMatch(/s-maxage=60/);
    });

    it('answers 503 without any data when the Storefront API is down', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({}, 502)));
        const res = await run({ op: 'products' });
        expect(res.code).toBe(503);
        expect(res.body).toEqual({ error: { code: 'STORE_UNAVAILABLE', message: expect.any(String) } });
        expect(res.headers['Cache-Control']).toBe('no-store');
    });

    it('accepts only known operations and GET', async () => {
        expect((await run({ op: 'carts' })).code).toBe(400);
        expect((await run({ op: 'product', handle: '../x' })).code).toBe(400);
        expect((await run({ op: 'products' }, 'POST')).code).toBe(405);
    });

    it('maps a missing product to 404', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({}, 404)));
        expect((await run({ op: 'product', handle: 'nao-existe' })).code).toBe(404);
    });
});

describe('injectHead (server-rendered store head)', () => {
    const template = `<!doctype html><html><head>
  <meta name="description" content="site" />
  <meta name="robots" content="index, follow" />
  <link rel="canonical" href="https://fleekauthority.com/" />
  <meta property="og:title" content="site" />
  <meta name="twitter:title" content="site" />
  <title>Site</title>
  <script id="page-structured-data" type="application/ld+json">{"site":true}</script>
</head><body><div id="root"></div></body></html>`;

    it('replaces every page-specific tag exactly once, with real price data', () => {
        const meta = productPageMeta(normalizeProduct(rawModal), 'https://fleekauthority.com');
        const html = injectHead(template, meta, 'https://fleekauthority.com');
        expect(html.match(/<title>/g)).toHaveLength(1);
        expect(html).toContain('<title>Camiseta Tech Modal | Fleek Authority</title>');
        expect(html.match(/name="robots"/g)).toHaveLength(1);
        expect(html).toContain(`content="${STORE_ROBOTS}"`);
        expect(html).toContain('href="https://fleekauthority.com/loja/camiseta-tech-modal-trabalho"');
        expect(html).not.toContain('{"site":true}');
        const json = JSON.parse(html.match(/application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
        const product = json['@graph'].find((node) => node['@type'] === 'Product');
        const inStock = product.offers.filter((offer) => offer.availability.endsWith('InStock'));
        expect(inStock.map((offer) => offer.name).sort()).toEqual(['Azul Marinho / M', 'Preto / G']);
        expect(product.offers.every((offer) => offer.price === '139.90' && offer.priceCurrency === 'BRL')).toBe(true);
        // Colors with no stock at all are not offered.
        expect(product.offers.some((offer) => offer.name.startsWith('Azul Royal'))).toBe(false);
    });

    it('keeps dollar replacement patterns ($&, $\' and $`) in catalog text literal', () => {
        const product = normalizeProduct({ ...rawModal, seo_description: "Por R$ 139 $& mais R$'99 e $` fim" });
        const html = injectHead(template, productPageMeta(product, 'https://fleekauthority.com'), 'https://fleekauthority.com');
        expect(html.match(/<\/head>/g)).toHaveLength(1);
        expect(html.match(/<body>/g)).toHaveLength(1);
        const json = JSON.parse(html.match(/application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
        const node = json['@graph'].find((entry) => entry['@type'] === 'Product');
        expect(node.description).toBe("Por R$ 139 $& mais R$'99 e $` fim");
        expect(html).toContain('content="Por R$ 139 $&amp; mais R$&#039;99 e $` fim"');
    });

    it('replaces the tags of the real index.html exactly once', () => {
        const real = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
        const html = injectHead(real, productPageMeta(normalizeProduct(rawModal), 'https://fleekauthority.com'), 'https://fleekauthority.com');
        for (const pattern of [/<title>/g, /name="description"/g, /name="robots"/g, /rel="canonical"/g, /property="og:title"/g,
            /property="og:url"/g, /name="twitter:title"/g, /id="page-structured-data"/g, /<\/head>/g]) {
            expect(html.match(pattern), String(pattern)).toHaveLength(1);
        }
        expect(html).toContain(`content="${STORE_ROBOTS}"`);
        expect(html).not.toContain('Transforme seu estilo com John Styles</title>');
        JSON.parse(html.match(/application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    });

    it('escapes values and keeps the script tag from being closed early', () => {
        const meta = {
            ...productPageMeta(normalizeProduct(rawModal)),
            title: '"><script>alert(1)</script>',
            structuredData: { x: '</script><script>alert(1)</script>' },
        };
        const html = injectHead(template, meta, 'https://fleekauthority.com');
        expect(html).not.toContain('<script>alert(1)</script>');
        expect(html).toContain('\\u003c/script>');
    });
});
