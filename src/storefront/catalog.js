import { COMPOSITION_DECISIONS, PHOTO_VIEWS, PRODUCT_EDITORIAL } from './config.js';

/**
 * Pure normalization of the Nuvemshop Storefront API catalog.
 *
 * Shared by the browser and by the serverless functions (`api/_storefront.js`,
 * `api/store-page.js`), so it must not touch `window`, `document` or Node APIs.
 *
 * Every price, stock figure and image that leaves this module comes from the
 * API response. Nothing here invents a value: when a field is missing the
 * result says so (null / empty list) and the interface decides how to be
 * honest about it. Three things from config.js are applied on top: the
 * composition the partners decided, the store's own text about each piece, and
 * which color each photo shows.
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
 * One house format for composition, whatever the editor typed:
 * "93%algodão / 7% Elastano." → "93% algodão, 7% elastano".
 * Percentages and fiber names are kept exactly; only spacing, separators,
 * the trailing period and the case of "elastano" are normalized.
 */
export function formatComposition(value = '') {
    return String(value)
        .replace(/\.$/, '')
        // "/" separates fibres, except in a weight ("170 g/m²").
        .split(/\s*(?:(?<!\d),|,(?!\d)|[;+]|\/(?!m[²2])|\s-\s|\se\s(?=\d))\s*/)
        .map((part) => part.replace(/(\d)\s*%\s*/, '$1% ').replace(/\belastano\b/i, 'elastano').trim())
        .filter(Boolean)
        .join(', ');
}

/**
 * The composition to show: the partners' decision while the panel still has
 * the figures it replaced (or none), otherwise whatever the panel says.
 */
function decidedComposition(productId, fromPanel) {
    const decision = COMPOSITION_DECISIONS[productId];
    if (!decision) return fromPanel;
    const percentages = (fromPanel?.match(/\d+(?:,\d+)?(?=\s*%)/g) || []).join('/');
    return !percentages || percentages === decision.outdated ? decision.shown : fromPanel;
}

/** The editor sometimes glues two sentences ("por você.Funciona"): add the missing space. */
function unglueSentences(line) {
    return line.replace(/([a-zà-ÿ])([.!?])([A-ZÀ-Ý])/g, '$1$2 $3');
}

/**
 * Turns the product's HTML description into plain paragraphs. The admin
 * editor pastes Word markup (inline Calibri styles, empty paragraphs), and
 * rendering third-party HTML would be an XSS surface, so we keep the text only.
 * Returns { paragraphs, composition }: the "Composição:" line is lifted out
 * because it is the single most useful fact for the fabric comparison.
 */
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

/** Position of an attribute in a variant's `values`; -1 when the product does not have it. */
function findAttributeIndex(attributes, pattern) {
    return attributes.findIndex((attribute) => pattern.test(String(attribute).trim()));
}

function sizeRank(size) {
    const index = SIZE_ORDER.indexOf(String(size).toUpperCase());
    return index >= 0 ? index : SIZE_ORDER.length;
}

/** Renditions Nuvemshop's CDN serves (any other width answers 403). */
const RENDITION_WIDTHS = [240, 320, 480, 640];
const LARGEST_RENDITION = 1024;

/**
 * Nuvemshop's CDN serves resized WebP renditions by swapping the size suffix
 * of the file name (-240-0.webp … -1024-1024.webp). The last one is 1024 px
 * wide, or the original width when the photo is smaller: images are never
 * enlarged. Returns { src, srcSet, thumb }, or just the original src when the
 * URL does not follow that pattern.
 */
export function imageSources(src, originalWidth) {
    if (!src) return { src: '', srcSet: '', thumb: '' };
    const match = String(src).match(/^(.*)-(\d+)-(\d+)\.(png|jpe?g|webp)$/i);
    if (!match) return { src, srcSet: '', thumb: src };
    const base = match[1];
    const fullWidth = Math.min(originalWidth || LARGEST_RENDITION, LARGEST_RENDITION);
    const full = `${base}-1024-1024.webp`;
    const entries = RENDITION_WIDTHS
        .filter((width) => width < fullWidth)
        .map((width) => `${base}-${width}-0.webp ${width}w`);
    entries.push(`${full} ${fullWidth}w`);
    return { src: full, srcSet: entries.join(', '), thumb: `${base}-240-0.webp` };
}

function normalizeImage(image, tiedColors) {
    if (!image?.src) return null;
    // A photo tied to variants of several colors shows no color in particular.
    const tied = tiedColors.get(image.id);
    const known = PHOTO_VIEWS[image.id];
    return {
        id: image.id,
        src: image.src,
        alt: image.alt || '',
        width: Number(image.width) || null,
        height: Number(image.height) || null,
        color: tied ? (tied.size === 1 ? [...tied][0] : null) : known?.color ?? null,
        view: known?.view ?? null,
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
        sku: variant.sku || null,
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

/** What every variant that fills `field` agrees on; null when none does, or they differ. */
function sharedValue(variants, field) {
    const values = new Set(variants.map((variant) => variant?.[field]).filter(Boolean));
    return values.size === 1 ? [...values][0] : null;
}

/**
 * Normalizes one Storefront API product (requested with PRODUCT_FIELDS).
 * Returns null for unpublished products, products without variants and
 * products the page could not sell safely.
 */
export function normalizeProduct(raw) {
    if (!raw || typeof raw !== 'object' || raw.published === false) return null;
    const attributes = Array.isArray(raw.attributes) ? raw.attributes : [];
    // By name: a product with only "Tamanho" must not have its sizes read as
    // colors. A size under another name ("Numeração") is the attribute left.
    const colorIndex = findAttributeIndex(attributes, /^(cor|cores|colou?rs?)$/i);
    const namedSize = findAttributeIndex(attributes, /^(tamanhos?|sizes?)$/i);
    const others = attributes.map((_, index) => index).filter((index) => index !== colorIndex);
    const sizeIndex = namedSize >= 0 || others.length !== 1 ? namedSize : others[0];

    const rawVariants = Array.isArray(raw.variants) ? raw.variants : [];
    const variants = rawVariants
        .filter((variant) => variant && variant.visible !== false)
        .map((variant) => normalizeVariant(variant, colorIndex, sizeIndex))
        .sort((a, b) => a.position - b.position);
    if (variants.length === 0) return null;
    // A third attribute (short or long sleeve) leaves two variants with the
    // same color and size. The page cannot ask which one, so it would sell the
    // wrong piece: keep the product out until the store learns to ask.
    if (new Set(variants.map((variant) => `${variant.color}|${variant.size}`)).size < variants.length) {
        console.warn(`Store: product ${raw.id} left out, its variants differ by more than color and size.`);
        return null;
    }

    const colors = [];
    const tiedColors = new Map(); // photo id → colors whose variants point at it
    for (const variant of variants) {
        if (!variant.color) continue;
        let color = colors.find((entry) => entry.name === variant.color);
        if (!color) {
            color = { name: variant.color, available: false };
            colors.push(color);
        }
        if (variant.available) color.available = true;
        if (variant.imageId) {
            tiedColors.set(variant.imageId, (tiedColors.get(variant.imageId) || new Set()).add(variant.color));
        }
    }
    const images = (Array.isArray(raw.images) ? raw.images : [])
        .map((image) => normalizeImage(image, tiedColors))
        .filter(Boolean);

    const sizes = [...new Set(variants.map((variant) => variant.size).filter(Boolean))]
        .sort((a, b) => sizeRank(a) - sizeRank(b));

    const prices = variants.map((variant) => variant.price).filter((price) => price !== null);
    const availablePrices = variants.filter((variant) => variant.available).map((variant) => variant.price);
    const pricePool = availablePrices.length ? availablePrices : prices;
    const { paragraphs, composition } = parseDescription(raw.description);
    const about = PRODUCT_EDITORIAL[raw.id]?.about;

    return {
        id: raw.id,
        handle: raw.handle,
        name: shortProductName(raw.name),
        fullName: raw.name || '',
        seoTitle: raw.seo_title || '',
        seoDescription: raw.seo_description || '',
        brand: raw.brand || 'Fleek Authority',
        descriptionTitle: about?.title ?? null,
        description: about?.paragraphs ?? paragraphs,
        composition: decidedComposition(raw.id, composition),
        gender: sharedValue(rawVariants, 'gender'),
        ageGroup: sharedValue(rawVariants, 'age_group'),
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

/** Sizes in stock in a color, in the catalog's order. */
export function availableSizes(product, colorName) {
    return (product?.sizes || []).filter((size) => findVariant(product, colorName, size)?.available);
}

export function findVariant(product, color, size) {
    return product?.variants.find((variant) => variant.color === color && variant.size === size) || null;
}

/**
 * Photos for the chosen color: its own, then the ones that show no color in
 * particular (a label, a detail). Another color's photo only appears when
 * there is nothing else to show, and `photoAlt` still names its real color.
 */
export function galleryFor(product, colorName) {
    if (!product) return [];
    const gallery = [
        ...product.images.filter((image) => colorName && image.color === colorName),
        ...product.images.filter((image) => !image.color),
    ];
    return gallery.length ? gallery : product.images.slice(0, 1);
}

/** The one photo that stands for a color (card, bag, share image). */
export function imageForColor(product, colorName) {
    return galleryFor(product, colorName)[0] || null;
}

/** Color the store shows first: the first one with stock. */
export function defaultColor(product) {
    return purchasableColors(product)[0]?.name || product?.colors[0]?.name || null;
}
