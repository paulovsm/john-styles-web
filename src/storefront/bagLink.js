import { displayName } from './config.js';

/**
 * A link that brings the bag already chosen, for whoever picked the pieces
 * somewhere else: an AI assistant, a message from a friend.
 *
 *   /loja?sacola=923535399-2,1029647695-1    (variant id, then how many)
 *
 * The link only names pieces. Name, photo, price and stock always come from
 * the store, and paying still takes the shopper's own tap. The plain
 * `?sacola=1`, without a list, just opens the bag (navigation.js).
 */

/** More than this of one piece is a mistake in the link, not a purchase. */
const MAX_UNITS = 99;

/**
 * @param {string|null} value the `sacola` parameter
 * @returns {Array<{variantId: number|null, quantity: number}>|null} null when it brings no list.
 *   An entry nobody can read has no id: like a piece that is gone, the shopper is told about it.
 */
export function readBagLink(value) {
    if (!value || value === '1') return null;
    const asked = new Map();
    for (const entry of value.split(',').map((part) => part.trim()).filter(Boolean)) {
        const [, id, units = '1'] = entry.match(/^(\d+)(?:-(\d+))?$/) || [];
        const key = id ? Number(id) : null;
        asked.set(key, Math.min(MAX_UNITS, (asked.get(key) || 0) + Math.max(1, Number(units))));
    }
    return [...asked].map(([variantId, quantity]) => ({ variantId, quantity }));
}

/**
 * What the link asks for, checked against the catalog.
 *
 * @returns {{items: Array<{productId, variantId, quantity, stock}>, problems: string[]}}
 *   `items` go to the bag; `problems` say, in words, what stayed out and why.
 */
export function matchBagLink(asked, products) {
    const items = [];
    const problems = [];
    let gone = false;
    for (const { variantId, quantity } of asked) {
        const product = products.find((entry) => entry.variants.some((variant) => variant.id === variantId));
        const variant = product?.variants.find((entry) => entry.id === variantId);
        const name = variant && [displayName(product), variant.color, variant.size].filter(Boolean).join(', ');
        if (!variant) gone = true;
        else if (!variant.available) problems.push(`${name}: esgotou e ficou de fora.`);
        else {
            items.push({ productId: product.id, variantId, quantity, stock: variant.stock });
            if (variant.stock !== null && variant.stock < quantity) problems.push(`${name}: só há ${variant.stock} em estoque.`);
        }
    }
    if (gone) problems.push('O link pede algo que não existe na loja, e isso ficou de fora.');
    return { items, problems };
}
