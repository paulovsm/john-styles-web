import { PRODUCT_IDS } from './config.js';

/**
 * "Monte sua semana": a work week built only from what is in stock in the
 * shopper's size. Pure and deterministic, so the same stock and size always
 * give the same proposal.
 *
 * The plan never promises a piece the stock cannot deliver: every slot is
 * taken from the remaining real stock, substitutions are flagged, and days
 * that cannot be filled are reported instead of hidden.
 */

export const WEEKDAYS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta'];

/** Preferred product per day: varies texture and formality across the week. */
const DAY_PLAN = [PRODUCT_IDS.modal, PRODUCT_IDS.egyptian, PRODUCT_IDS.polo, PRODUCT_IDS.modal, PRODUCT_IDS.egyptian];
const COLOR_ROTATION = ['Preto', 'Azul Marinho'];

function stockOf(variant) {
    return variant.stock === null ? Infinity : variant.stock;
}

/** Every purchasable (product, variant) pair in a size. */
export function optionsForSize(products, size) {
    const options = [];
    for (const product of products) {
        for (const variant of product.variants) {
            if (variant.size === size && variant.available && variant.price !== null) {
                options.push({ product, variant });
            }
        }
    }
    return options;
}

/** Sizes in which at least one product can be bought, in catalog order. */
export function sizesInStock(products) {
    const ordered = [];
    for (const product of products) {
        for (const size of product.sizes) {
            if (!ordered.includes(size)) ordered.push(size);
        }
    }
    return ordered.filter((size) => optionsForSize(products, size).length > 0);
}

/**
 * @param {Array} products normalized products
 * @param {string} size
 * @param {number} pieces 1–5
 * @returns {{days: Array<{day:string, option:object|null, substituted:boolean}>, filled:number}}
 */
export function buildWeek(products, size, pieces = 5) {
    const count = Math.max(1, Math.min(WEEKDAYS.length, Math.round(pieces)));
    const options = optionsForSize(products, size);
    const used = new Map(); // variantId -> units planned
    const usedProducts = new Map(); // productId -> units planned
    const left = (option) => stockOf(option.variant) - (used.get(option.variant.id) || 0);

    const days = [];
    for (let index = 0; index < count; index += 1) {
        const preferredProduct = DAY_PLAN[index % DAY_PLAN.length];
        const preferredColor = COLOR_ROTATION[index % COLOR_ROTATION.length];
        const withStock = options.filter((option) => left(option) > 0);

        const exact = withStock.find((option) => option.product.id === preferredProduct && option.variant.color === preferredColor);
        const sameProduct = withStock.find((option) => option.product.id === preferredProduct);
        // Substitute: the product used least so far, then the most stock left.
        const fallback = [...withStock].sort((a, b) =>
            (usedProducts.get(a.product.id) || 0) - (usedProducts.get(b.product.id) || 0)
            || left(b) - left(a))[0];
        const option = exact || sameProduct || fallback || null;

        if (option) {
            used.set(option.variant.id, (used.get(option.variant.id) || 0) + 1);
            usedProducts.set(option.product.id, (usedProducts.get(option.product.id) || 0) + 1);
        }
        days.push({ day: WEEKDAYS[index], option, substituted: Boolean(option && option.product.id !== preferredProduct) });
    }
    return { days, filled: days.filter((day) => day.option).length };
}

/** Products with at least one purchasable variant in a size. */
export function productsForSize(products, size) {
    const ids = new Set(optionsForSize(products, size).map((option) => option.product.id));
    return products.filter((product) => ids.has(product.id));
}

/**
 * "Só uma peça": a one-slot plan for a chosen product, in the same shape as
 * buildWeek so the rest of the flow (swap, lines, total) is shared. Picks
 * the first color of the usual rotation that is in stock, then any color.
 * When the product has nothing in the size, the slot is empty, never faked.
 *
 * @returns {{days: Array<{day:string, option:object|null, substituted:boolean}>, filled:number}}
 */
export function buildSingle(products, size, productId) {
    const options = optionsForSize(products, size).filter((option) => option.product.id === productId);
    const option = COLOR_ROTATION.map((color) => options.find((entry) => entry.variant.color === color)).find(Boolean)
        || options[0]
        || null;
    return { days: [{ day: 'Peça', option, substituted: false }], filled: option ? 1 : 0 };
}

/**
 * Replaces one day's piece, keeping the plan within stock. Returns the new
 * days array, or the same array when the choice is not in stock anymore.
 */
export function swapDay(days, dayIndex, option) {
    if (!option) return days;
    const planned = days.reduce((count, day, index) =>
        index !== dayIndex && day.option?.variant.id === option.variant.id ? count + 1 : count, 0);
    if (planned + 1 > stockOf(option.variant)) return days;
    return days.map((day, index) => (index === dayIndex ? { ...day, option, substituted: false } : day));
}

/** Options a given day may switch to (stock left once the other days are counted). */
export function choicesForDay(days, dayIndex, options) {
    return options.filter((option) => {
        const planned = days.reduce((count, day, index) =>
            index !== dayIndex && day.option?.variant.id === option.variant.id ? count + 1 : count, 0);
        return planned < stockOf(option.variant);
    });
}

/** Aggregates the plan into cart lines: [{productId, variantId, quantity}]. */
export function weekToLines(days) {
    const lines = new Map();
    for (const { option } of days) {
        if (!option) continue;
        const key = option.variant.id;
        const line = lines.get(key) || { productId: option.product.id, variantId: option.variant.id, quantity: 0 };
        line.quantity += 1;
        lines.set(key, line);
    }
    return [...lines.values()];
}

export function weekTotal(days) {
    return days.reduce((sum, { option }) => sum + (option ? option.variant.price : 0), 0);
}
