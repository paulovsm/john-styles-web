import {
    PRODUCT_FIELDS,
    STOREFRONT_BASE_URL,
    normalizeProduct,
} from '../src/storefront/catalog.js';
import { sortForShowcase } from '../src/storefront/config.js';

/**
 * Server-side access to the Nuvemshop Storefront API catalog (read-only).
 *
 * Cart, shipping and checkout calls do NOT go through here: the Storefront API
 * answers them with `Access-Control-Allow-Origin: *` and rate-limits per
 * client address (120 requests per window). Proxying them would put every
 * shopper behind our server's single address and one shared quota.
 *
 * Catalog reads do come through here, because they gain from it: one cached
 * response serves every visitor, the server-rendered <head> reuses it, and a
 * short Storefront outage can be bridged with the last real answer.
 */

export const FRESH_MS = 60_000;          // serve from memory without refetching
export const STALE_IF_ERROR_MS = 600_000; // after a failed refetch, a real answer this old is still served
const REQUEST_TIMEOUT_MS = 8_000;
const MAX_PAGES = 5;

export class StorefrontError extends Error {
    constructor(status, code, message) {
        super(message);
        this.name = 'StorefrontError';
        this.status = status;
        this.code = code;
    }
}

const cache = new Map();

export function clearStorefrontCache() {
    cache.clear();
}

async function fetchJson(path, { fetchImpl = globalThis.fetch, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const response = await fetchImpl(`${STOREFRONT_BASE_URL}${path}`, {
            headers: { Accept: 'application/json' },
            signal: controller.signal,
        });
        if (response.status === 404) throw new StorefrontError(404, 'NOT_FOUND', 'Product not found');
        if (!response.ok) {
            throw new StorefrontError(503, 'STORE_UNAVAILABLE', `Storefront API answered ${response.status}`);
        }
        return await response.json();
    } catch (error) {
        if (error instanceof StorefrontError) throw error;
        throw new StorefrontError(503, 'STORE_UNAVAILABLE', error?.name === 'AbortError' ? 'Storefront API timed out' : 'Storefront API unreachable');
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Memoizes `load` under `key`: fresh for FRESH_MS; when a refetch fails, the
 * last successful value keeps being served (flagged stale) for up to
 * STALE_IF_ERROR_MS. Past that — or with nothing cached — the error surfaces.
 * Not-found answers are never bridged with stale data.
 */
export async function cached(key, load, { now = Date.now() } = {}) {
    const entry = cache.get(key);
    if (entry && now - entry.at < FRESH_MS) return { value: entry.value, stale: false };
    try {
        const value = await load();
        cache.set(key, { value, at: now });
        return { value, stale: false };
    } catch (error) {
        if (error?.code !== 'NOT_FOUND' && entry && now - entry.at < STALE_IF_ERROR_MS) {
            return { value: entry.value, stale: true };
        }
        if (error?.code === 'NOT_FOUND') cache.delete(key);
        throw error;
    }
}

export async function loadProducts(options = {}) {
    const products = [];
    for (let page = 1; page <= MAX_PAGES; page += 1) {
        const body = await fetchJson(`/products?fields=${PRODUCT_FIELDS}&page=${page}`, options);
        const rows = Array.isArray(body?.data) ? body.data : [];
        products.push(...rows);
        const totalPages = Number(body?.pagination?.total_pages) || 1;
        if (page >= totalPages || rows.length === 0) break;
    }
    return sortForShowcase(products.map(normalizeProduct).filter(Boolean));
}

/** A handle is a URL slug; an id is all digits. Anything else is rejected before any fetch. */
export function isValidProductKey(key) {
    return typeof key === 'string' && /^[a-z0-9][a-z0-9-]{0,199}$/i.test(key);
}

export async function loadProduct(key, options = {}) {
    if (!isValidProductKey(key)) throw new StorefrontError(400, 'INVALID_INPUT', 'Invalid product handle');
    const raw = await fetchJson(`/products/${encodeURIComponent(key)}?fields=${PRODUCT_FIELDS}`, options);
    const product = normalizeProduct(raw);
    if (!product) throw new StorefrontError(404, 'NOT_FOUND', 'Product not found');
    return product;
}

export function getProducts(options) {
    return cached('products', () => loadProducts(options));
}

export function getProduct(key, options) {
    return cached(`product:${String(key).toLowerCase()}`, () => loadProduct(key, options));
}
