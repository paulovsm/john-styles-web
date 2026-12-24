import { defaultColor, imageForColor, imageSources } from './catalog.js';
import { displayName } from './config.js';
import { choicePath } from './links.js';

/**
 * A store piece as the try-on needs it: what to show, the photo the image
 * model dresses the person with, and the way back to buy it.
 *
 * Null when that color is gone or has no photo of its own: generating from
 * another color's photo would show the person something they did not pick.
 */
export function tryOnPiece(product, { color, size }) {
    const chosen = color || defaultColor(product);
    const photo = imageForColor(product, chosen);
    if (!photo || photo.color !== chosen) return null;

    const title = displayName(product);
    const { src, thumb } = imageSources(photo.src, photo.width);
    return {
        title,
        color: chosen,
        size,
        thumb,
        path: choicePath(product, { color: chosen, size }),
        // Same shape as a wardrobe item, so the generation is the same for both.
        item: {
            id: `loja:${product.id}`,
            category: 'tops',
            name: `${title}, ${chosen}`,
            image: src,
            wornInPhoto: true,
        },
    };
}
