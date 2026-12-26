import { ORGANIZATION_ID, absoluteSiteUrl, breadcrumbSchema, organizationSchema } from '../utils/seo.js';
import { defaultColor, galleryFor, imageForColor, imageSources, purchasableColors } from './catalog.js';
import {
    PRODUCT_EDITORIAL,
    STORE_CONTACT_EMAIL,
    STORE_INDEXABLE,
    STORE_NAME,
    STORE_PATH,
    displayName,
    photoAlt,
    productUse,
} from './config.js';
import { choicePath, productPath } from './links.js';

/**
 * Meta and JSON-LD for the store, shared by the browser (useDocumentMeta) and
 * the server-rendered page (api/store-page.js). Prices and availability come
 * from the normalized product; nothing here has a default price. Addresses are
 * always the official ones, whatever host answered the request.
 */

export const STORE_ROBOTS = STORE_INDEXABLE ? 'index, follow' : 'noindex, nofollow';

export const STORE_HOME_TITLE = `Camisetas e polo masculinas para trabalho | ${STORE_NAME}`;
export const STORE_HOME_DESCRIPTION = 'Camisetas masculinas de algodão egípcio e tech modal e polo piquet Pima, em preto e azul marinho. Escolha o tamanho certo e monte sua semana de trabalho.';

/** Size of the image made for link previews (api/store-photo.js). */
export const SHARE_IMAGE = Object.freeze({ width: 1200, height: 630 });

const seller = { ...organizationSchema(), email: STORE_CONTACT_EMAIL };

const crumbs = (...items) => breadcrumbSchema([
    { name: STORE_NAME, path: '/' },
    { name: 'Loja', path: STORE_PATH },
    ...items,
]);

export function productDescription(product) {
    return product.seoDescription || productUse(product) || product.description[0] || displayName(product);
}

export function productTitle(product) {
    return `${PRODUCT_EDITORIAL[product.id]?.searchTitle || product.fullName || displayName(product)} | ${STORE_NAME}`;
}

/**
 * The photo for link previews. A cut-out photo (PNG) has black under its
 * transparency, and an app that ignores it would show a black shirt on black:
 * `foto.png` serves the same photo over the store's light frame.
 */
function shareImage(product) {
    const photo = product && imageForColor(product, defaultColor(product));
    if (!photo) return { image: '/og.jpg', imageAlt: STORE_NAME, imageSize: SHARE_IMAGE };
    const imageAlt = photoAlt(product, photo);
    return /\.png$/i.test(photo.src)
        ? { image: `${productPath(product)}/foto.png`, imageAlt, imageSize: SHARE_IMAGE }
        : { image: imageSources(photo.src, photo.width).src, imageAlt };
}

/** Who the piece is for, only as the panel states it. */
function audience(product) {
    if (!product.gender) return null;
    return {
        '@type': 'PeopleAudience',
        suggestedGender: product.gender,
        ...(product.ageGroup === 'adult' ? { suggestedMinAge: 13 } : {}),
    };
}

/**
 * A ProductGroup with one Product per color and size on sale, each with its
 * own photo, link, price and availability. Colors with no stock at all are
 * hidden in the store, so they stay out: their links would lead nowhere.
 */
export function productSchema(product) {
    const url = absoluteSiteUrl(productPath(product));
    const sellable = new Set(purchasableColors(product).map((color) => color.name));
    const variants = product.variants.filter((variant) => (
        variant.price !== null && (sellable.size === 0 || sellable.has(variant.color))
    ));
    const people = audience(product);
    return {
        '@type': 'ProductGroup',
        '@id': `${url}#product`,
        name: product.fullName || displayName(product),
        description: productDescription(product),
        url,
        productGroupID: String(product.id),
        brand: { '@type': 'Brand', name: product.brand || STORE_NAME },
        ...(product.composition ? { material: product.composition } : {}),
        ...(people ? { audience: people } : {}),
        variesBy: [
            product.colors.length > 0 && 'https://schema.org/color',
            product.sizes.length > 0 && 'https://schema.org/size',
        ].filter(Boolean),
        hasVariant: variants.map((variant) => ({
            '@type': 'Product',
            name: [displayName(product), variant.color, variant.size].filter(Boolean).join(' '),
            sku: variant.sku || String(variant.id),
            ...(variant.color ? { color: variant.color } : {}),
            ...(variant.size ? { size: variant.size } : {}),
            image: galleryFor(product, variant.color).map((image) => imageSources(image.src, image.width).src),
            offers: {
                '@type': 'Offer',
                url: absoluteSiteUrl(choicePath(product, variant)),
                price: variant.price.toFixed(2),
                priceCurrency: product.currency,
                availability: `https://schema.org/${variant.available ? 'InStock' : 'OutOfStock'}`,
                itemCondition: 'https://schema.org/NewCondition',
                seller: { '@id': ORGANIZATION_ID },
            },
        })),
    };
}

export function productPageMeta(product) {
    return {
        title: productTitle(product),
        description: productDescription(product),
        ...shareImage(product),
        canonical: absoluteSiteUrl(productPath(product)),
        robots: STORE_ROBOTS,
        structuredData: {
            '@context': 'https://schema.org',
            '@graph': [
                seller,
                productSchema(product),
                crumbs({ name: displayName(product), path: productPath(product) }),
            ],
        },
    };
}

export function storeHomeMeta(products = []) {
    const url = absoluteSiteUrl(STORE_PATH);
    return {
        title: STORE_HOME_TITLE,
        description: STORE_HOME_DESCRIPTION,
        ...shareImage(products.find((product) => product.images.length)),
        canonical: url,
        robots: STORE_ROBOTS,
        structuredData: {
            '@context': 'https://schema.org',
            '@graph': [
                seller,
                {
                    '@type': 'CollectionPage',
                    '@id': `${url}#webpage`,
                    url,
                    name: STORE_HOME_TITLE,
                    description: STORE_HOME_DESCRIPTION,
                    inLanguage: 'pt-BR',
                    ...(products.length ? {
                        mainEntity: {
                            '@type': 'ItemList',
                            itemListElement: products.map((product, index) => ({
                                '@type': 'ListItem',
                                position: index + 1,
                                url: absoluteSiteUrl(productPath(product)),
                                name: displayName(product),
                            })),
                        },
                    } : {}),
                },
                crumbs(),
            ],
        },
    };
}

const pieceUrl = (handle) => absoluteSiteUrl(`${STORE_PATH}/${encodeURIComponent(handle)}`);

/** An address that leads to no piece: out of the index. */
export function missingProductMeta(handle) {
    return { title: `Peça não encontrada | ${STORE_NAME}`, canonical: pieceUrl(handle), robots: 'noindex, nofollow' };
}

/** A store page while the catalog does not answer: the store, with no piece and no price. */
export function storeUnavailableMeta(handle) {
    return { ...storeHomeMeta(), ...(handle ? { canonical: pieceUrl(handle) } : {}) };
}
