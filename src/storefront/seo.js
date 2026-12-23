import { imageSources, purchasableColors } from './catalog.js';
import { STORE_INDEXABLE, STORE_NAME, STORE_PATH, displayName, productUse } from './config.js';

/**
 * Meta and JSON-LD for the store, shared by the browser (useDocumentMeta) and
 * the server-rendered head (api/store-page.js). Prices and availability come
 * from the normalized product; nothing here has a default price.
 */

export const DEFAULT_ORIGIN = 'https://fleekauthority.com';
export const STORE_ROBOTS = STORE_INDEXABLE ? 'index, follow' : 'noindex, nofollow';

export const STORE_HOME_TITLE = 'Loja Fleek Authority | Básicos para a semana de trabalho';
export const STORE_HOME_DESCRIPTION = 'Camisetas de algodão egípcio e tech modal e polo piquet Pima em preto e azul marinho. Escolha o tamanho certo e monte sua semana de trabalho.';

const abs = (path, origin) => new URL(path, origin).href;

export function productPath(product) {
    return `${STORE_PATH}/${product.handle}`;
}

function organization(origin) {
    return {
        '@type': 'Organization',
        '@id': `${origin}/#organization`,
        name: STORE_NAME,
        url: `${origin}/`,
        logo: { '@type': 'ImageObject', url: `${origin}/FA_Icon_White.avif` },
    };
}

function breadcrumb(items, origin) {
    return {
        '@type': 'BreadcrumbList',
        itemListElement: items.map((item, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            name: item.name,
            item: abs(item.path, origin),
        })),
    };
}

function availabilityUrl(available) {
    return available ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock';
}

export function productDescription(product) {
    return product.seoDescription || productUse(product) || product.description[0] || displayName(product);
}

export function productTitle(product) {
    return `${displayName(product)} | ${STORE_NAME}`;
}

export function productImage(product) {
    const image = product.images[0];
    return image ? imageSources(image.src, image.width).src : '';
}

export function productSchema(product, origin = DEFAULT_ORIGIN) {
    const url = abs(productPath(product), origin);
    const sellable = new Set(purchasableColors(product).map((color) => color.name));
    return {
        '@type': 'Product',
        '@id': `${url}#product`,
        name: displayName(product),
        description: productDescription(product),
        url,
        image: product.images.map((image) => imageSources(image.src, image.width).src),
        brand: { '@type': 'Brand', name: product.brand || STORE_NAME },
        ...(product.composition ? { material: product.composition } : {}),
        // Colors with no stock at all are hidden in the store; their offers would point nowhere.
        offers: product.variants
            .filter((variant) => variant.price !== null && (sellable.size === 0 || sellable.has(variant.color)))
            .map((variant) => ({
                '@type': 'Offer',
                name: [variant.color, variant.size].filter(Boolean).join(' / '),
                url: `${url}?variante=${variant.id}`,
                price: variant.price.toFixed(2),
                priceCurrency: product.currency,
                availability: availabilityUrl(variant.available),
                itemCondition: 'https://schema.org/NewCondition',
                seller: { '@id': `${origin}/#organization` },
            })),
    };
}

export function productPageMeta(product, origin = DEFAULT_ORIGIN) {
    return {
        title: productTitle(product),
        description: productDescription(product),
        image: productImage(product),
        imageAlt: displayName(product),
        canonical: productPath(product),
        robots: STORE_ROBOTS,
        structuredData: {
            '@context': 'https://schema.org',
            '@graph': [
                organization(origin),
                productSchema(product, origin),
                breadcrumb([
                    { name: STORE_NAME, path: '/' },
                    { name: 'Loja', path: STORE_PATH },
                    { name: displayName(product), path: productPath(product) },
                ], origin),
            ],
        },
    };
}

export function storeHomeMeta(products = [], origin = DEFAULT_ORIGIN) {
    const first = products.find((product) => product.images.length);
    return {
        title: STORE_HOME_TITLE,
        description: STORE_HOME_DESCRIPTION,
        image: first ? productImage(first) : '/og.jpg',
        imageAlt: first ? displayName(first) : STORE_NAME,
        canonical: STORE_PATH,
        robots: STORE_ROBOTS,
        structuredData: {
            '@context': 'https://schema.org',
            '@graph': [
                organization(origin),
                {
                    '@type': 'CollectionPage',
                    '@id': `${abs(STORE_PATH, origin)}#webpage`,
                    url: abs(STORE_PATH, origin),
                    name: STORE_HOME_TITLE,
                    description: STORE_HOME_DESCRIPTION,
                    inLanguage: 'pt-BR',
                    ...(products.length ? {
                        mainEntity: {
                            '@type': 'ItemList',
                            itemListElement: products.map((product, index) => ({
                                '@type': 'ListItem',
                                position: index + 1,
                                url: abs(productPath(product), origin),
                                name: displayName(product),
                            })),
                        },
                    } : {}),
                },
                breadcrumb([
                    { name: STORE_NAME, path: '/' },
                    { name: 'Loja', path: STORE_PATH },
                ], origin),
            ],
        },
    };
}
