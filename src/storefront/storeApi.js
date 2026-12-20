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

export class StoreError extends Error {
    constructor(code, message, status = 0) {
        super(message);
        this.name = 'StoreError';
        this.code = code;
        this.status = status;
    }
}

const API_ERROR_CODES = {
    cart_not_found: 'CART_NOT_FOUND',
    invalid_zip_code: 'INVALID_ZIP',
    product_not_found: 'NOT_FOUND',
    variant_not_found: 'NOT_FOUND',
};

async function request(url, { method = 'GET', body, fetchImpl = globalThis.fetch } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let response;
    try {
        response = await fetchImpl(url, {
            method,
            headers: body === undefined
                ? { Accept: 'application/json' }
                : { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: controller.signal,
        });
    } catch (error) {
        throw new StoreError(
            'NETWORK',
            error?.name === 'AbortError' ? 'A loja demorou demais para responder.' : 'Sem conexão com a loja.',
        );
    } finally {
        clearTimeout(timer);
    }

    let payload = null;
    try {
        payload = await response.json();
    } catch {
        payload = null;
    }
    if (!response.ok) {
        const apiCode = payload?.error?.code;
        const code = API_ERROR_CODES[apiCode] || apiCode || (response.status === 404 ? 'NOT_FOUND' : 'STORE_UNAVAILABLE');
        throw new StoreError(String(code).toUpperCase(), payload?.error?.message || 'A loja não respondeu.', response.status);
    }
    return payload;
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

export async function createCart(options) {
    return normalizeCart(await request(cartUrl(), { method: 'POST', body: {}, ...options }));
}

export async function getCart(cartId, options) {
    return normalizeCart(await request(cartUrl(`/${encodeURIComponent(cartId)}`), options));
}

export async function addLineItem(cartId, { productId, variantId, quantity }, options) {
    return normalizeCart(await request(cartUrl(`/${encodeURIComponent(cartId)}/line-items`), {
        method: 'POST',
        body: { product_id: productId, variant_id: variantId, quantity },
        ...options,
    }));
}

export async function updateLineItem(cartId, lineId, quantity, options) {
    return normalizeCart(await request(cartUrl(`/${encodeURIComponent(cartId)}/line-items/${encodeURIComponent(lineId)}`), {
        method: 'PATCH',
        body: { quantity },
        ...options,
    }));
}

export async function removeLineItem(cartId, lineId, options) {
    return normalizeCart(await request(cartUrl(`/${encodeURIComponent(cartId)}/line-items/${encodeURIComponent(lineId)}`), {
        method: 'DELETE',
        ...options,
    }));
}

export async function createCheckout(cartId, options) {
    const payload = await request(cartUrl(`/${encodeURIComponent(cartId)}/checkout`), { method: 'POST', body: {}, ...options });
    const url = payload?.checkout_url;
    // Only ever send the shopper to an https checkout URL the API gave us.
    if (typeof url !== 'string' || !/^https:\/\//i.test(url)) {
        throw new StoreError('STORE_UNAVAILABLE', 'O checkout não respondeu com um endereço válido.');
    }
    return url;
}

// ---- Shipping ---------------------------------------------------------------

export function normalizeZip(value = '') {
    return String(value).replace(/\D/g, '').slice(0, 8);
}

export async function fetchShippingOptions({ variantId, quantity = 1, zipCode }, options) {
    const zip = normalizeZip(zipCode);
    if (zip.length !== 8) throw new StoreError('INVALID_ZIP', 'Digite um CEP com 8 números.');
    const payload = await request(`${STOREFRONT_BASE_URL}/shipping-options`, {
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
            dateLabel: option.date || '',
            minDays: option.days_until?.working_start ?? option.days_until?.start ?? null,
            maxDays: option.days_until?.working_end ?? option.days_until?.end ?? null,
        }))
        .filter((option) => option.name && Number.isFinite(option.price))
        .sort((a, b) => a.price - b.price);
}
