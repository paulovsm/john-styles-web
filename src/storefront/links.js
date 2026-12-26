import { defaultColor, findVariant, purchasableColors } from './catalog.js';
import { STORE_PATH } from './config.js';

/**
 * Addresses of a product page, with or without a color and size chosen. Pure,
 * and shared with the server (api/store-page.js), so nothing here touches
 * `window`. The address of the try-on is in tryOnLink.js.
 */

export function productPath(product) {
    return `${STORE_PATH}/${product.handle}`;
}

/**
 * Writes the shopper's choice into the product page's parameters:
 * `?variante=<id>` once it is one sellable piece, `?cor=<name>` while only the
 * color is chosen. Everything else (campaign tags, the open bag) stays.
 */
export function withChoice(params, product, { color, size }) {
    const next = new URLSearchParams(params);
    next.delete('variante');
    next.delete('cor');
    const variant = findVariant(product, color, size);
    if (variant) next.set('variante', String(variant.id));
    else if (color) next.set('cor', color);
    return next;
}

/** Address of the product page with a choice made. */
export function choicePath(product, choice) {
    const query = withChoice('', product, choice).toString();
    return `${productPath(product)}${query ? `?${query}` : ''}`;
}

/**
 * The choice an address asks for. A size is never chosen for the shopper: it
 * only comes from a link that names a piece in stock. When the piece sold out
 * or is gone, `message` says so instead of silently offering another.
 *
 * @returns {{color: string|null, size: string|null, message: string}}
 */
export function readChoice(product, params) {
    const start = { color: defaultColor(product), size: null, message: '' };
    const isSold = (name) => purchasableColors(product).some((entry) => entry.name === name);
    const asked = params.get('variante');
    if (!asked) {
        const color = params.get('cor');
        return isSold(color) ? { ...start, color } : start;
    }
    if (!product.available) return start; // The page already says that everything is sold out.

    const variant = product.variants.find((entry) => String(entry.id) === asked);
    if (!variant) return { ...start, message: 'A opção deste link não existe mais. Escolha cor e tamanho.' };
    if (variant.available) return { color: variant.color, size: variant.size, message: '' };
    const name = [variant.color, variant.size].filter(Boolean).join(' ');
    return isSold(variant.color)
        ? { color: variant.color, size: null, message: `${name} esgotou. Escolha outro tamanho ou cor.` }
        : { ...start, message: `${name} esgotou. Estas são as cores disponíveis.` };
}
