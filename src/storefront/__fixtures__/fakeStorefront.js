import { normalizeProduct } from '../catalog.js';
import { rawEgyptian, rawModal, rawPolo } from './storefront.js';

/**
 * A Storefront API with memory, for tests. It follows the published contract
 * (v0.18.0), because the store once passed every test against a stub that
 * added quantities when the real API sets them:
 *
 *   - POST line-items SETS the variant's quantity; repeating it changes nothing.
 *   - Stock never rejects a line: it is only reported in `availability`.
 *   - A cart that became an order answers 404; one in payment answers 409.
 *
 * `fetch` is a drop-in for the browser's. `calls` lists every request made.
 */
export function createFakeStorefront({ raws = [rawEgyptian, rawModal, rawPolo] } = {}) {
    const products = raws.map(normalizeProduct);
    const variants = new Map(products.flatMap((product) => product.variants.map((variant) => [variant.id, { product, variant }])));
    const carts = new Map();
    const calls = [];
    let sequence = 0;
    let catalogDown = false;
    /** Requests to fail next, in order: 'network' | status | { status, code, headers } | { status, afterWriting: true }. */
    const failures = [];

    const answer = (body, status = 200, headers = {}) => ({
        ok: status < 400,
        status,
        headers: { get: (name) => headers[name] ?? null },
        json: async () => body,
    });
    const failed = (status, code, headers) => answer({ error: { code, message: code } }, status, headers);

    const cartAnswer = (cart, status = 200) => {
        const lines = cart.lines.map((line) => {
            const { product, variant } = variants.get(line.variantId);
            const stock = variant.stock ?? null;
            const state = stock === 0 ? 'out_of_stock' : 'insufficient_stock';
            return {
                id: line.id,
                product_id: product.id,
                variant_id: variant.id,
                name: product.fullName,
                variant_options: variant.values.map((value) => ({ value })),
                // The API sends the product's main photo when the variant has none.
                image: { id: product.images[0].id, src: product.images[0].src, width: 2000, height: 3000 },
                quantity: line.quantity,
                instructions: { can_remove: true, can_update_quantity: true },
                cost: { unit_price: String(variant.price), total: String(variant.price * line.quantity) },
                availability: { status: stock === null || line.quantity <= stock ? 'available' : state, available_quantity: stock },
            };
        });
        const total = lines.reduce((sum, line) => sum + Number(line.cost.total), 0).toFixed(2);
        return answer({
            cart: {
                id: cart.id,
                currency: 'BRL',
                total_quantity: lines.reduce((sum, line) => sum + line.quantity, 0),
                cost: { subtotal: total, discount: '0.00', total },
                line_items: lines,
            },
        }, status);
    };

    function cartRequest(path, method, body) {
        if (path === '/carts' && method === 'POST') {
            sequence += 1;
            const cart = { id: `cart_${sequence}`, lines: [], state: 'open' };
            carts.set(cart.id, cart);
            return cartAnswer(cart, 201);
        }
        const [, id, resource, lineId] = path.match(/^\/carts\/([^/]+)(?:\/([^/]+))?(?:\/([^/]+))?$/) || [];
        const cart = carts.get(id);
        if (!cart || cart.state === 'ordered') return failed(404, 'cart_not_found');
        if (cart.state === 'locked') return failed(409, 'cart_locked');
        if (!resource) return cartAnswer(cart);
        if (resource === 'checkout') {
            return answer({ checkout_url: `https://loja.fleekauthority.com/checkout/v3/proxy/${id}/abc` });
        }
        const line = cart.lines.find((entry) => (lineId ? entry.id === lineId : entry.variantId === body.variant_id));
        if (method === 'POST') {
            if (!variants.has(body.variant_id)) return failed(422, 'line_item_rejected');
            if (line) line.quantity = body.quantity;
            else {
                sequence += 1;
                cart.lines.push({ id: `line_${sequence}`, variantId: body.variant_id, quantity: body.quantity });
            }
        } else if (method === 'PATCH') {
            if (!line) return failed(404, 'line_item_not_found');
            line.quantity = body.quantity;
        } else if (method === 'DELETE') {
            cart.lines = cart.lines.filter((entry) => entry !== line);
        }
        return cartAnswer(cart);
    }

    function catalogRequest(url) {
        if (catalogDown) return failed(503, 'STORE_UNAVAILABLE');
        const params = new URLSearchParams(url.split('?')[1]);
        if (params.get('op') === 'products') return answer({ data: products, stale: false });
        const product = products.find((entry) => entry.handle === params.get('handle'));
        return product ? answer({ data: product, stale: false }) : failed(404, 'NOT_FOUND');
    }

    return {
        products,
        carts,
        calls,
        failNext: (...list) => failures.push(...list),
        setCatalogDown: (down) => { catalogDown = down; },
        /** Requests that wrote a line, as [variantId, quantity]. */
        writes: () => calls
            .filter((call) => call.method === 'POST' && call.url.endsWith('/line-items'))
            .map((call) => [call.body.variant_id, call.body.quantity]),
        /** What is in a cart, as { [variantId]: quantity }. */
        contents: (id = [...carts.keys()].at(-1)) => Object.fromEntries(
            (carts.get(id)?.lines || []).map((line) => [line.variantId, line.quantity]),
        ),
        fetch: async (url, init = {}) => {
            const method = init.method || 'GET';
            const body = init.body ? JSON.parse(init.body) : undefined;
            calls.push({ url, method, body });
            if (url.startsWith('/api/store')) return catalogRequest(url);
            const path = url.replace(/^https:\/\/storefront-api\.tiendanube\.com\/[^/]+\/stores\/\d+/, '');
            const failure = failures.shift();
            if (failure === 'network') throw new TypeError('Failed to fetch');
            if (failure) {
                const { status, code = 'upstream_error', headers, afterWriting } = typeof failure === 'number' ? { status: failure } : failure;
                if (afterWriting) cartRequest(path, method, body);
                return failed(status, code, headers);
            }
            return cartRequest(path, method, body);
        },
    };
}
