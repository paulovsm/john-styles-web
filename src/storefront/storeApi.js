import { STOREFRONT_BASE_URL } from './catalog.js';
import { normalizeCart } from './cart.js';

/**
 * Browser access to the store.
 *
 * - Catalog: our own `/api/store` (cached, shared with the server-rendered head).
 * - Cart, shipping and checkout: straight to the Nuvemshop Storefront API,
 *   which allows any origin and rate-limits per shopper address. See
 *   docs/loja-headless-prototipo.md, "Desvios da implementação".
 */

const REQUEST_TIMEOUT_MS = 10_000;
const RETRY_DELAY_MS = 700;
/** A longer Retry-After than this is not worth a silent wait: the shopper is told instead. */
const MAX_RETRY_DELAY_MS = 3_000;

export class StoreError extends Error {
    constructor(code, message, status = 0, { retryAfterMs = null } = {}) {
        super(message);
        this.name = 'StoreError';
        this.code = code;
        this.status = status;
        /** Wait before trying the same request again; null = trying again would not help. */
        this.retryAfterMs = retryAfterMs;
    }
}

const API_ERROR_CODES = {
    cart_not_found: 'CART_NOT_FOUND',
    cart_locked: 'CART_LOCKED',
    line_item_rejected: 'REJECTED',
    invalid_zip_code: 'INVALID_ZIP',
    product_not_found: 'NOT_FOUND',
    variant_not_found: 'NOT_FOUND',
    // Our own /api/store: a handle with a stray character ("…trabalho.") names no product.
    INVALID_INPUT: 'NOT_FOUND',
};

/** 429 changed nothing and says how long to wait; a 5xx may pass on a second try. */
function retryDelay(response) {
    if (response.status !== 429) return response.status >= 500 ? RETRY_DELAY_MS : null;
    const seconds = Number(response.headers?.get?.('Retry-After'));
    const wait = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : RETRY_DELAY_MS;
    return wait <= MAX_RETRY_DELAY_MS ? wait : null;
}

async function request(url, { method = 'GET', body, fetchImpl = globalThis.fetch } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let response;
    let payload = null;
    try {
        response = await fetchImpl(url, {
            method,
            headers: body === undefined
                ? { Accept: 'application/json' }
                : { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: controller.signal,
        });
        // Read under the same timer: a server that stalls halfway must not hang the bag.
        payload = await response.json().catch((error) => {
            if (error instanceof SyntaxError) return null;
            throw error;
        });
    } catch (error) {
        const timedOut = error?.name === 'AbortError';
        throw new StoreError(
            'NETWORK',
            timedOut ? 'A loja demorou demais para responder.' : 'Sem conexão com a loja.',
            0,
            { retryAfterMs: timedOut ? null : RETRY_DELAY_MS },
        );
    } finally {
        clearTimeout(timer);
    }

    if (!response.ok) {
        const apiCode = payload?.error?.code;
        const code = API_ERROR_CODES[apiCode] || apiCode || (response.status === 404 ? 'NOT_FOUND' : 'STORE_UNAVAILABLE');
        throw new StoreError(
            String(code).toUpperCase(),
            payload?.error?.message || 'A loja não respondeu.',
            response.status,
            { retryAfterMs: retryDelay(response) },
        );
    }
    return payload;
}

/**
 * One silent second try. Safe for every cart call: they set a value or read
 * one, so repeating a request that did go through changes nothing.
 */
async function requestTwice(url, options) {
    try {
        return await request(url, options);
    } catch (error) {
        if (error?.retryAfterMs === null || error?.retryAfterMs === undefined) throw error;
        await new Promise((resolve) => { setTimeout(resolve, error.retryAfterMs); });
        return request(url, options);
    }
}

// ---- Catalog (through /api/store) -----------------------------------------

const catalogCache = new Map();

function catalogRequest(key, url, options) {
    if (!catalogCache.has(key)) {
        const promise = request(url, options).then((payload) => payload.data);
        // A failure must not be memoized: "Tentar de novo" has to really retry.
        promise.catch(() => catalogCache.delete(key));
        catalogCache.set(key, promise);
    }
    return catalogCache.get(key);
}

export function clearCatalogCache() {
    catalogCache.clear();
}

export function fetchProducts(options) {
    return catalogRequest('products', '/api/store?op=products', options);
}

export function fetchProduct(handle, options) {
    return catalogRequest(`product:${handle}`, `/api/store?op=product&handle=${encodeURIComponent(handle)}`, options);
}

/** Seeds the per-product cache from the list so opening a product from the showcase is instant. */
export function primeProduct(product) {
    if (product?.handle && !catalogCache.has(`product:${product.handle}`)) {
        catalogCache.set(`product:${product.handle}`, Promise.resolve(product));
    }
}

// ---- Cart (direct to the Storefront API) ----------------------------------

const cartUrl = (path = '') => `${STOREFRONT_BASE_URL}/carts${path}`;

/** A cart, or an error: an answer without one must never read as "empty bag". */
async function cartFrom(answer) {
    const cart = normalizeCart(await answer);
    if (!cart) throw new StoreError('STORE_UNAVAILABLE', 'A loja respondeu sem a sacola.');
    return cart;
}

export async function createCart(options) {
    return cartFrom(requestTwice(cartUrl(), { method: 'POST', body: {}, ...options }));
}

export async function getCart(cartId, options) {
    return cartFrom(requestTwice(cartUrl(`/${encodeURIComponent(cartId)}`), options));
}

/** Sets how many units of a variant the cart holds. It does not add: see `linesToSet`. */
export async function setLineItem(cartId, { productId, variantId, quantity }, options) {
    return cartFrom(requestTwice(cartUrl(`/${encodeURIComponent(cartId)}/line-items`), {
        method: 'POST',
        body: { product_id: productId, variant_id: variantId, quantity },
        ...options,
    }));
}

export async function updateLineItem(cartId, lineId, quantity, options) {
    return cartFrom(requestTwice(cartUrl(`/${encodeURIComponent(cartId)}/line-items/${encodeURIComponent(lineId)}`), {
        method: 'PATCH',
        body: { quantity },
        ...options,
    }));
}

export async function removeLineItem(cartId, lineId, options) {
    return cartFrom(requestTwice(cartUrl(`/${encodeURIComponent(cartId)}/line-items/${encodeURIComponent(lineId)}`), {
        method: 'DELETE',
        ...options,
    }));
}

export async function createCheckout(cartId, options) {
    const payload = await requestTwice(cartUrl(`/${encodeURIComponent(cartId)}/checkout`), { method: 'POST', body: {}, ...options });
    const url = payload?.checkout_url;
    // Only ever send the shopper to an https checkout URL the API gave us.
    if (!isCheckoutUrl(url)) {
        throw new StoreError('STORE_UNAVAILABLE', 'O checkout não respondeu com um endereço válido.');
    }
    return url;
}

export function isCheckoutUrl(url) {
    return typeof url === 'string' && /^https:\/\//i.test(url);
}

// ---- Shipping ---------------------------------------------------------------

export function normalizeZip(value = '') {
    return String(value).replace(/\D/g, '').slice(0, 8);
}

export async function fetchShippingOptions({ variantId, quantity = 1, zipCode }, options) {
    const zip = normalizeZip(zipCode);
    if (zip.length !== 8) throw new StoreError('INVALID_ZIP', 'Digite um CEP com 8 números.');
    const payload = await requestTwice(`${STOREFRONT_BASE_URL}/shipping-options`, {
        method: 'POST',
        body: { variant_id: variantId, quantity, zip_code: zip },
        ...options,
    });
    return (Array.isArray(payload?.shipping_options) ? payload.shipping_options : [])
        .map((option) => ({
            code: option.code,
            name: option.name,
            detail: option.detail || '',
            price: option.price === null || option.price === undefined ? null : Number(option.price),
            minDate: option.min_date || '',
            maxDate: option.max_date || '',
            dateLabel: option.date || '',
            minDays: option.days_until?.working_start ?? option.days_until?.start ?? null,
            maxDays: option.days_until?.working_end ?? option.days_until?.end ?? null,
        }))
        .filter((option) => option.name && Number.isFinite(option.price))
        .sort((a, b) => a.price - b.price);
}
