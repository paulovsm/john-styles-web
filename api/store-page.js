import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getProduct, getProducts } from './_storefront.js';
import { STATIC_HEAD, storeHomeBody, storeMissingBody, storeProductBody, storeUnavailableBody } from './_storeBody.js';
import { missingProductMeta, productPageMeta, storeHomeMeta, storeUnavailableMeta } from '../src/storefront/seo.js';
import { SITE_URL } from '../src/utils/seo.js';

/**
 * The HTML of /loja and /loja/:handle (rewritten here by vercel.json). It is
 * the app's own page from dist/index.html with the store's <head> (title,
 * description, robots, canonical, Open Graph, Twitter, JSON-LD) and, beside the
 * app's root, the page as text and links for whoever does not run JavaScript.
 *
 * Honesty rule: price and availability only ever come from a live (or briefly
 * remembered) Storefront answer. If the API fails, the page goes out as 503
 * with no product data at all: people still get the app and its own error
 * screen, and search engines keep what they knew instead of indexing it.
 */

const CDN_CACHE = 'public, max-age=0, s-maxage=60, stale-while-revalidate=300';
const RETRY_AFTER_SECONDS = 300;
let cachedTemplate;

function template() {
    if (cachedTemplate) return cachedTemplate;
    cachedTemplate = readFileSync(join(process.cwd(), 'dist', 'index.html'), 'utf8');
    return cachedTemplate;
}

export function resetTemplateCache() {
    cachedTemplate = undefined;
}

/** Never the request's Host: whoever sends the request writes that header. */
const siteOrigin = () => (process.env.PUBLIC_SITE_URL || SITE_URL).replace(/\/$/, '');

export function escapeHtml(value = '') {
    return String(value)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
}

/** Replaces the page-specific head tags of the SPA template with `meta`. */
export function injectHead(html, meta, origin) {
    const canonical = escapeHtml(new URL(meta.canonical, origin).href);
    const image = escapeHtml(new URL(meta.image || '/og.jpg', origin).href);
    const title = escapeHtml(meta.title);
    const description = escapeHtml(meta.description || '');
    const imageAlt = escapeHtml(meta.imageAlt || '');
    const tags = [
        `<title>${title}</title>`,
        `<meta name="description" content="${description}" />`,
        `<meta name="robots" content="${escapeHtml(meta.robots)}" />`,
        `<link rel="canonical" href="${canonical}" />`,
        '<meta property="og:type" content="website" />',
        '<meta property="og:site_name" content="Fleek Authority" />',
        `<meta property="og:title" content="${title}" />`,
        `<meta property="og:description" content="${description}" />`,
        `<meta property="og:url" content="${canonical}" />`,
        '<meta property="og:locale" content="pt_BR" />',
        `<meta property="og:image" content="${image}" />`,
        meta.imageSize && `<meta property="og:image:width" content="${meta.imageSize.width}" />`,
        meta.imageSize && `<meta property="og:image:height" content="${meta.imageSize.height}" />`,
        `<meta property="og:image:alt" content="${imageAlt}" />`,
        '<meta name="twitter:card" content="summary_large_image" />',
        `<meta name="twitter:title" content="${title}" />`,
        `<meta name="twitter:description" content="${description}" />`,
        `<meta name="twitter:image" content="${image}" />`,
        `<meta name="twitter:image:alt" content="${imageAlt}" />`,
        meta.structuredData
            && `<script id="page-structured-data" type="application/ld+json">${JSON.stringify(meta.structuredData).replace(/</g, '\\u003c')}</script>`,
    ].filter(Boolean).join('\n  ');

    const stripped = html
        .replace(/<title>[\s\S]*?<\/title>\s*/i, '')
        .replace(/<meta\s+name="(?:description|robots|twitter:[^"]+)"[^>]*>\s*/gi, '')
        .replace(/<meta\s+property="og:[^"]+"[^>]*>\s*/gi, '')
        .replace(/<link\s+rel="canonical"[^>]*>\s*/gi, '')
        .replace(/<script\s+id="page-structured-data"[^>]*>[\s\S]*?<\/script>\s*/i, '');
    // Function replacer: a string replacement would expand `$&`, `$'` and `` $` ``
    // found in catalog text (e.g. "R$'" in a description) into pieces of the page.
    return stripped.replace('</head>', () => `  ${tags}\n</head>`);
}

/** Puts the text version of the page right after the app's root. */
export function injectBody(html, body) {
    return html
        .replace('</head>', () => `  ${STATIC_HEAD}\n</head>`)
        .replace(/<div id="root">\s*<\/div>/, (root) => `${root}\n  ${body}`);
}

/** What to answer for an address: status, head and text. */
async function pageFor(handle) {
    try {
        const { value: product, stale } = handle ? await getProduct(handle) : {};
        const { value: products, stale: staleList } = await getProducts();
        return {
            status: 200,
            cacheable: !(stale || staleList),
            meta: product ? productPageMeta(product) : storeHomeMeta(products),
            body: product ? storeProductBody(product, products) : storeHomeBody(products),
        };
    } catch (error) {
        if (error?.code === 'NOT_FOUND' || error?.code === 'INVALID_INPUT') {
            return { status: 404, meta: missingProductMeta(handle), body: storeMissingBody() };
        }
        console.error('Store page without catalog:', error?.message);
        return { status: 503, meta: storeUnavailableMeta(handle), body: storeUnavailableBody() };
    }
}

export default async function handler(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD');
        return res.status(405).send('Method not allowed');
    }

    let html;
    try {
        html = template();
    } catch (error) {
        console.error('store-page: dist/index.html missing', error?.message);
        return res.status(500).send('Store page unavailable');
    }

    const handle = String([req.query?.handle].flat()[0] || '');
    const { status, cacheable = false, meta, body } = await pageFor(handle);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', cacheable ? CDN_CACHE : 'no-store');
    if (status === 503) res.setHeader('Retry-After', String(RETRY_AFTER_SECONDS));
    return res.status(status).send(req.method === 'HEAD' ? '' : injectBody(injectHead(html, meta, siteOrigin()), body));
}
