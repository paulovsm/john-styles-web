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
 * Catalog reads do come through here, because they gain from it: one answer
 * serves every visitor, the server-rendered page reuses it, and a short
 * Storefront outage can be bridged with the last real answer.
 *
 * The whole catalog is one request and one copy in memory. A product page is
 * looked up in it, so an invented address never reaches the Storefront API,
 * and the showcase and the product page cannot disagree about a price.
 */

export const FRESH_MS = 60_000;           // served from memory without asking again
export const STALE_IF_ERROR_MS = 600_000; // while asking fails, a real answer this old is still served
export const RETRY_AFTER_MS = 15_000;     // after a failure, how long until the next attempt
const REQUEST_TIMEOUT_MS = 4_000;         // the full list normally takes about 0.4 s
const MAX_PAGES = 5;                      // 30 products each; past that the lookup needs rethinking

export class StorefrontError extends Error {
    constructor(status, code, message) {
        super(message);
        this.name = 'StorefrontError';
        this.status = status;
        this.code = code;
    }
}

const unavailable = (message) => new StorefrontError(503, 'STORE_UNAVAILABLE', message);

const EMPTY = Object.freeze({ products: null, at: 0, failure: null, failedAt: 0, loading: null });
const memory = { ...EMPTY };

export function clearStorefrontCache() {
    Object.assign(memory, EMPTY);
}

async function fetchJson(path, { fetchImpl = globalThis.fetch, timeoutMs = REQUEST_TIMEOUT_MS } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const response = await fetchImpl(`${STOREFRONT_BASE_URL}${path}`, {
            headers: { Accept: 'application/json' },
            signal: controller.signal,
        });
        if (!response.ok) throw unavailable(`Storefront API answered ${response.status}`);
        return await response.json();
    } catch (error) {
        if (error instanceof StorefrontError) throw error;
        throw unavailable(error?.name === 'AbortError' ? 'Storefront API timed out' : 'Storefront API unreachable');
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Every page of the catalog, normalized and in showcase order. One product the
 * store cannot read stays out without taking the others along. An answer
 * without a list is a failure: it must never read as "nothing for sale".
 */
export async function loadProducts(options = {}) {
    const products = [];
    let unreadable = 0;
    for (let page = 1; page <= MAX_PAGES; page += 1) {
        const body = await fetchJson(`/products?fields=${PRODUCT_FIELDS}&page=${page}`, options);
        if (!Array.isArray(body?.data)) throw unavailable('Storefront API answered without a product list');
        for (const raw of body.data) {
            try {
                products.push(normalizeProduct(raw));
            } catch (error) {
                unreadable += 1;
                console.error(`Store: product ${raw?.id} could not be read and stays out:`, error?.message);
            }
        }
        const totalPages = Number(body?.pagination?.total_pages) || 1;
        if (page >= totalPages || body.data.length === 0) break;
    }
    const readable = products.filter(Boolean);
    if (unreadable > 0 && readable.length === 0) throw unavailable('No product in the answer could be read');
    return sortForShowcase(readable);
}

async function refresh(now, options) {
    try {
        const products = await loadProducts(options);
        Object.assign(memory, { products, at: now, failure: null });
        return products;
    } catch (error) {
        Object.assign(memory, { failure: error, failedAt: now });
        throw error;
    } finally {
        memory.loading = null;
    }
}

/**
 * The catalog as `{ value, stale }`. Visitors who arrive together share one
 * request. After a failure nobody waits for the next RETRY_AFTER_MS: they get
 * the last real answer, flagged stale, while it is at most STALE_IF_ERROR_MS
 * old. Past that, or with nothing in memory, the error surfaces.
 */
export async function getProducts({ now = Date.now(), ...options } = {}) {
    if (memory.products && now - memory.at < FRESH_MS) return { value: memory.products, stale: false };
    if (!memory.failure || now - memory.failedAt >= RETRY_AFTER_MS) {
        memory.loading ??= refresh(now, options);
        try {
            return { value: await memory.loading, stale: false };
        } catch {
            // What is in memory may still do; otherwise the failure is thrown below.
        }
    }
    if (memory.products && now - memory.at < STALE_IF_ERROR_MS) return { value: memory.products, stale: true };
    throw memory.failure;
}

/** A handle is a URL slug; an id is all digits. */
export function isValidProductKey(key) {
    return typeof key === 'string' && /^[a-z0-9][a-z0-9-]{0,199}$/i.test(key);
}

/** One product by handle or id, from the same copy that feeds the showcase. */
export async function getProduct(key, options) {
    if (!isValidProductKey(key)) throw new StorefrontError(400, 'INVALID_INPUT', 'Invalid product handle');
    const { value, stale } = await getProducts(options);
    const wanted = key.toLowerCase();
    const product = value.find((entry) => String(entry.handle).toLowerCase() === wanted || String(entry.id) === wanted);
    if (!product) throw new StorefrontError(404, 'NOT_FOUND', 'Product not found');
    return { value: product, stale };
}
