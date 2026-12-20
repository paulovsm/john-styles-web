import { parseMoney, shortProductName } from './catalog.js';

/**
 * Pure helpers for the Storefront API cart. The cart lives in Nuvemshop; this
 * module only reshapes its answers and decides what the shopper may do next.
 */

/** Line statuses the API reports when the cart asks for more than exists. */
const BLOCKING_STATUSES = new Set(['out_of_stock', 'insufficient_stock', 'unavailable']);

export function normalizeCart(raw) {
    const cart = raw?.cart ?? raw;
    if (!cart || typeof cart !== 'object' || !cart.id) return null;
    const lines = (Array.isArray(cart.line_items) ? cart.line_items : []).map((line) => {
        const availability = line.availability || {};
        const availableQuantity = availability.available_quantity;
        return {
            id: String(line.id),
            productId: line.product_id,
            variantId: line.variant_id,
            name: shortProductName(line.name),
            options: (Array.isArray(line.variant_options) ? line.variant_options : [])
                .map((option) => option?.value)
                .filter(Boolean),
            image: line.image?.src
                ? { src: line.image.src, width: line.image.width || null, height: line.image.height || null }
                : null,
            quantity: Number(line.quantity) || 0,
            unitPrice: parseMoney(line.cost?.unit_price),
            total: parseMoney(line.cost?.total),
            status: availability.status || 'available',
            // null = the API did not say; treat as "no known ceiling".
            availableQuantity: Number.isFinite(Number(availableQuantity)) && availableQuantity !== null
                ? Number(availableQuantity)
                : null,
            canRemove: line.instructions?.can_remove !== false,
            canUpdateQuantity: line.instructions?.can_update_quantity !== false,
        };
    });
    return {
        id: String(cart.id),
        currency: cart.currency || 'BRL',
        totalQuantity: Number(cart.total_quantity) || lines.reduce((sum, line) => sum + line.quantity, 0),
        subtotal: parseMoney(cart.cost?.subtotal),
        discount: parseMoney(cart.cost?.discount),
        total: parseMoney(cart.cost?.total),
        lines,
    };
}

export function isLineBlocked(line) {
    if (!line) return false;
    if (BLOCKING_STATUSES.has(line.status)) return true;
    return line.availableQuantity !== null && line.quantity > line.availableQuantity;
}

/**
 * The Storefront API accepts out-of-stock variants and quantities above
 * stock, and only flags them per line. Checkout must not start while any line
 * is blocked: the shopper would discover it only on the Nuvemshop page.
 */
export function cartBlockers(cart) {
    return (cart?.lines || []).filter(isLineBlocked);
}

export function canCheckout(cart) {
    return Boolean(cart && cart.lines.length > 0 && cartBlockers(cart).length === 0);
}

/** Quantity of a variant already in the cart. */
export function quantityInCart(cart, variantId) {
    return (cart?.lines || [])
        .filter((line) => line.variantId === variantId)
        .reduce((sum, line) => sum + line.quantity, 0);
}

/**
 * How many more units of a variant can go in the cart, from the catalog's
 * real stock. null stock = not managed (no ceiling).
 */
export function remainingStock(variant, cart) {
    if (!variant) return 0;
    if (!variant.available) return 0;
    if (variant.stock === null) return Infinity;
    return Math.max(0, variant.stock - quantityInCart(cart, variant.id));
}

export function lineMessage(line) {
    if (!isLineBlocked(line)) return '';
    if (line.status === 'out_of_stock' || line.availableQuantity === 0) {
        return 'Esgotou. Remova para finalizar a compra.';
    }
    if (line.availableQuantity !== null) {
        const units = line.availableQuantity === 1 ? 'unidade disponível' : 'unidades disponíveis';
        return `Só há ${line.availableQuantity} ${units}. Ajuste a quantidade para finalizar.`;
    }
    return 'Indisponível no momento. Remova para finalizar a compra.';
}
