/**
 * Pure normalization of the Nuvemshop Storefront API catalog.
 *
 * Shared by the browser and by the serverless functions (`api/_storefront.js`,
 * `api/store-page.js`), so it must not touch `window`, `document` or Node APIs.
 *
 * Every price, stock figure and image that leaves this module comes from the
 * API response. Nothing here invents a value: when a field is missing the
 * result says so (null / empty list) and the interface decides how to be
 * honest about it.
 */

export const STOREFRONT_API_VERSION = '2026-11';
export const STOREFRONT_STORE_ID = '3645415';
export const STOREFRONT_BASE_URL =
    `https://storefront-api.tiendanube.com/${STOREFRONT_API_VERSION}/stores/${STOREFRONT_STORE_ID}`;

/** Fields requested for the catalog. `fields` is required to get anything but id/name/handle. */
export const PRODUCT_FIELDS = [
    'id',
    'name',
    'handle',
    'description',
    'attributes',
    'images',
    'variants',
    'categories',
    'seo_title',
    'seo_description',
    'brand',
    'published',
    'free_shipping',
].join(',');

/** Variants at or below this real stock are labelled "Últimas unidades". */
export const LOW_STOCK_THRESHOLD = 2;

const SIZE_ORDER = ['PP', 'P', 'M', 'G', 'GG', 'XG', 'XGG', 'EG', 'EGG'];

const NAMED_ENTITIES = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
    aacute: 'á', Aacute: 'Á', agrave: 'à', Agrave: 'À', acirc: 'â', Acirc: 'Â', atilde: 'ã', Atilde: 'Ã',
    eacute: 'é', Eacute: 'É', ecirc: 'ê', Ecirc: 'Ê', iacute: 'í', Iacute: 'Í',
    oacute: 'ó', Oacute: 'Ó', ocirc: 'ô', Ocirc: 'Ô', otilde: 'õ', Otilde: 'Õ',
    uacute: 'ú', Uacute: 'Ú', uuml: 'ü', Uuml: 'Ü', ccedil: 'ç', Ccedil: 'Ç',
    ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“',
    deg: '°', ordm: 'º', ordf: 'ª', reg: '®', trade: '™', copy: '©',
};

export function decodeEntities(text = '') {
    return String(text).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code) => {
        if (code[0] === '#') {
            const value = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
            return Number.isFinite(value) ? String.fromCodePoint(value) : match;
        }
        return NAMED_ENTITIES[code] ?? match;
    });
}

/**
 * Turns the product's HTML description into plain paragraphs. The admin
 * editor pastes Word markup (inline Calibri styles, empty paragraphs), and
 * rendering third-party HTML would be an XSS surface, so we keep the text only.
 * Returns { paragraphs, composition }: the "Composição:" line is lifted out
 * because it is the single most useful fact for the fabric comparison.
 */
/**
 * One house format for composition, whatever the editor typed:
 * "93%algodão / 7% Elastano." → "93% algodão, 7% elastano".
 * Percentages and fiber names are kept exactly; only spacing, separators,
 * the trailing period and the case of "elastano" are normalized.
 */
export function formatComposition(value = '') {
    return String(value)
        .replace(/\.$/, '')
        .split(/\s*(?:(?<!\d),|,(?!\d)|[;/+]|\s-\s|\se\s(?=\d))\s*/)
        .map((part) => part.trim().replace(/(\d)\s*%\s*/, '$1% ').replace(/\belastano\b/i, 'elastano'))
        .filter(Boolean)
        .join(', ');
}

/** The editor sometimes glues two sentences ("por você.Funciona"): add the missing space. */
function unglueSentences(line) {
    return line.replace(/([a-zà-ÿ])([.!?])([A-ZÀ-Ý])/g, '$1$2 $3');
}

export function parseDescription(html = '') {
    const text = decodeEntities(
        String(html)
            .replace(/<\s*br\s*\/?>/gi, '\n')
            .replace(/<\/\s*(p|div|li|h[1-6])\s*>/gi, '\n')
            .replace(/<[^>]*>/g, ''),
    );
    const lines = text
        .split('\n')
        .map((line) => line.replace(/\s+/g, ' ').trim())
        .filter(Boolean);

    let composition = null;
    const paragraphs = [];
    // The editor sometimes glues the internal reference onto the previous
    // sentence ("…9% elastano.Código do produto: Ref: 1101…"): cut it off.
    const withoutReference = lines
        .map((line) => line.replace(/\s*c[óo]digo do produto\s*:.*$/i, '').trim())
        .filter(Boolean);
    for (const line of withoutReference) {
        const compositionMatch = line.match(/^composi[çc][ãa]o\s*:\s*(.+)$/i);
        if (compositionMatch) {
            composition = formatComposition(compositionMatch[1].trim());
            continue;
        }
        // Internal reference codes are noise for the customer.
        if (/^(c[óo]digo do produto|ref\.?\s*:)/i.test(line)) continue;
        paragraphs.push(unglueSentences(line));
    }
    return { paragraphs, composition };
}

/** Parses an API money string ("139.90") into a number; null when absent or invalid. */
export function parseMoney(value) {
    if (value === null || value === undefined || value === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
}

/** "Camiseta Tech Modal Masculina | Estilo Executivo…" → "Camiseta Tech Modal Masculina". */
export function shortProductName(name = '') {
    return String(name).split('|')[0].trim();
}

function findAttributeIndex(attributes, pattern, fallback) {
    const index = attributes.findIndex((attribute) => pattern.test(String(attribute)));
    return index >= 0 ? index : fallback;
}

function sizeRank(size) {
    const index = SIZE_ORDER.indexOf(String(size).toUpperCase());
    return index >= 0 ? index : SIZE_ORDER.length;
}

/**
 * Nuvemshop's CDN serves resized WebP renditions by swapping the size suffix
 * of the file name (verified: -320-0.webp, -480-0.webp, -1024-1024.webp).
 * Returns { src, srcSet } with WebP renditions, or just the original src when
 * the URL does not follow that pattern.
 */
export function imageSources(src, originalWidth) {
    if (!src) return { src: '', srcSet: '' };
    const match = String(src).match(/^(.*)-(\d+)-(\d+)\.(png|jpe?g|webp)$/i);
    if (!match) return { src, srcSet: '' };
    const base = match[1];
    const widths = [320, 480].filter((width) => !originalWidth || width < originalWidth);
    const full = `${base}-1024-1024.webp`;
    const entries = widths.map((width) => `${base}-${width}-0.webp ${width}w`);
    entries.push(`${full} ${originalWidth || 1024}w`);
    return { src: full, srcSet: entries.join(', ') };
}

function normalizeImage(image) {
    if (!image?.src) return null;
    return {
        id: image.id,
        src: image.src,
        alt: image.alt || '',
        width: Number(image.width) || null,
        height: Number(image.height) || null,
    };
}

function normalizeVariant(variant, colorIndex, sizeIndex) {
    const values = Array.isArray(variant.values) ? variant.values : [];
    const price = parseMoney(variant.price);
    const promotional = parseMoney(variant.promotional_price);
    const compareAt = parseMoney(variant.compare_at_price);
    const effectivePrice = promotional !== null && price !== null && promotional < price ? promotional : price;
    const regularPrice = Math.max(price ?? 0, compareAt ?? 0);
    const managed = variant.stock_management !== false;
    const stock = managed ? Math.max(0, Number(variant.stock) || 0) : null;

    return {
        id: variant.id,
        productId: variant.product_id,
        color: values[colorIndex] ?? null,
        size: values[sizeIndex] ?? null,
        values,
        price: effectivePrice,
        // Only a real markdown gets a struck-through price; the API sends
        // compare_at_price equal to price on every Fleek variant today.
        compareAtPrice: effectivePrice !== null && regularPrice > effectivePrice ? regularPrice : null,
        stock, // null = stock not managed (always available)
        available: effectivePrice !== null && (stock === null || stock > 0),
        lowStock: stock !== null && stock > 0 && stock <= LOW_STOCK_THRESHOLD,
        imageId: variant.image_id ?? null,
        position: Number(variant.position) || 0,
    };
}

/**
 * Normalizes one Storefront API product (requested with PRODUCT_FIELDS).
 * Returns null for unpublished products or products without variants.
 */
export function normalizeProduct(raw) {
    if (!raw || typeof raw !== 'object' || raw.published === false) return null;
    const attributes = Array.isArray(raw.attributes) ? raw.attributes : [];
    const colorIndex = findAttributeIndex(attributes, /^cor|colou?r/i, 0);
    const sizeIndex = findAttributeIndex(attributes, /^tamanho|size/i, 1);

    const variants = (Array.isArray(raw.variants) ? raw.variants : [])
        .filter((variant) => variant && variant.visible !== false)
        .map((variant) => normalizeVariant(variant, colorIndex, sizeIndex))
        .sort((a, b) => a.position - b.position);
    if (variants.length === 0) return null;

    const images = (Array.isArray(raw.images) ? raw.images : []).map(normalizeImage).filter(Boolean);

    const colors = [];
    for (const variant of variants) {
        if (!variant.color) continue;
        let color = colors.find((entry) => entry.name === variant.color);
        if (!color) {
            color = { name: variant.color, available: false, imageId: variant.imageId };
            colors.push(color);
        }
        if (variant.available) color.available = true;
        if (!color.imageId && variant.imageId) color.imageId = variant.imageId;
    }

    const sizes = [...new Set(variants.map((variant) => variant.size).filter(Boolean))]
        .sort((a, b) => sizeRank(a) - sizeRank(b));

    const prices = variants.map((variant) => variant.price).filter((price) => price !== null);
    const availablePrices = variants.filter((variant) => variant.available).map((variant) => variant.price);
    const pricePool = availablePrices.length ? availablePrices : prices;
    const { paragraphs, composition } = parseDescription(raw.description);

    return {
        id: raw.id,
        handle: raw.handle,
        name: shortProductName(raw.name),
        fullName: raw.name || '',
        seoTitle: raw.seo_title || '',
        seoDescription: raw.seo_description || '',
        brand: raw.brand || 'Fleek Authority',
        description: paragraphs,
        composition,
        categories: (Array.isArray(raw.categories) ? raw.categories : [])
            .map((category) => ({ id: category.id, name: category.name, handle: category.handle })),
        attributes: { color: attributes[colorIndex] || 'Cor', size: attributes[sizeIndex] || 'Tamanho' },
        images,
        variants,
        colors,
        sizes,
        priceMin: pricePool.length ? Math.min(...pricePool) : null,
        priceMax: pricePool.length ? Math.max(...pricePool) : null,
        available: variants.some((variant) => variant.available),
        freeShipping: raw.free_shipping === true,
        currency: 'BRL',
    };
}

/** Colors that can actually be bought (at least one size in stock). */
export function purchasableColors(product) {
    return (product?.colors || []).filter((color) => color.available);
}

export function findVariant(product, color, size) {
    return product?.variants.find((variant) => variant.color === color && variant.size === size) || null;
}

/** Image for a color: the variant-linked image, else the first image. */
export function imageForColor(product, colorName) {
    if (!product) return null;
    const color = product.colors.find((entry) => entry.name === colorName);
    return product.images.find((image) => image.id === color?.imageId) || product.images[0] || null;
}

/**
 * Gallery for the chosen color, in decision order: the selected color first,
 * then images not tied to any color (back, detail), then other purchasable
 * colors. Images of colors with no stock at all are left out — showing a
 * color nobody can buy only creates a dead end.
 */
export function galleryFor(product, colorName) {
    if (!product) return [];
    const imageColor = new Map();
    for (const color of product.colors) {
        if (color.imageId) imageColor.set(color.imageId, color);
    }
    const selected = [];
    const neutral = [];
    const others = [];
    for (const image of product.images) {
        const color = imageColor.get(image.id);
        if (!color) neutral.push(image);
        else if (color.name === colorName) selected.push(image);
        else if (color.available) others.push(image);
    }
    return [...selected, ...neutral, ...others];
}

/** Default color/size for a product page: first purchasable color, first size in stock in it. */
export function defaultSelection(product) {
    const color = purchasableColors(product)[0]?.name || product?.colors[0]?.name || null;
    const size = product?.variants.find((variant) => variant.color === color && variant.available)?.size || null;
    return { color, size };
}
