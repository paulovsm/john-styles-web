import { getProduct, getProducts, isValidProductKey } from './_storefront.js';

/**
 * Read-only catalog endpoint for the store prototype.
 *
 *   GET /api/store?op=products
 *   GET /api/store?op=product&handle=<handle-or-id>
 *
 * Answers `{ data, stale }` or `{ error: { code, message } }`. There is no
 * static fallback catalog: when the Storefront API is down and no real answer
 * is cached, the client gets 503 and shows an honest error.
 */

const CDN_CACHE = 'public, max-age=0, s-maxage=60, stale-while-revalidate=300';

function sendError(res, status, code, message) {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(status).json({ error: { code, message } });
}

export default async function handler(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD');
        return sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Method not allowed');
    }

    const op = String(req.query?.op || '');
    try {
        let result;
        if (op === 'products') {
            result = await getProducts();
        } else if (op === 'product') {
            const handle = String(req.query?.handle || '');
            if (!isValidProductKey(handle)) return sendError(res, 400, 'INVALID_INPUT', 'Invalid product handle');
            result = await getProduct(handle);
        } else {
            return sendError(res, 400, 'UNKNOWN_OPERATION', 'Unknown operation');
        }
        // A stale answer must not be pinned in the CDN for another minute.
        res.setHeader('Cache-Control', result.stale ? 'no-store' : CDN_CACHE);
        return res.status(200).json({ data: result.value, stale: result.stale });
    } catch (error) {
        if (error?.code === 'NOT_FOUND') return sendError(res, 404, 'NOT_FOUND', 'Product not found');
        if (error?.code === 'INVALID_INPUT') return sendError(res, 400, 'INVALID_INPUT', 'Invalid product handle');
        console.error('Store catalog error:', error?.message);
        return sendError(res, 503, 'STORE_UNAVAILABLE', 'The store catalog is temporarily unavailable');
    }
}
