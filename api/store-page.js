import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getProduct, getProducts, isValidProductKey } from './_storefront.js';
import { STORE_HOME_DESCRIPTION, STORE_HOME_TITLE, STORE_ROBOTS, productPageMeta, storeHomeMeta } from '../src/storefront/seo.js';
import { STORE_PATH } from '../src/storefront/config.js';

/**
 * Server-rendered <head> for /loja and /loja/:handle (rewritten here by
 * vercel.json). The body stays the SPA from dist/index.html; only title,
 * description, robots, canonical, Open Graph, Twitter and JSON-LD are
 * replaced, so link previews and non-JS crawlers see the real product.
 *
 * Honesty rule: price and availability in the JSON-LD only ever come from a
 * live (or briefly cached) Storefront answer. If the API fails, the page goes
 * out with the generic store meta and no Product data at all.
 */

const FALLBACK_ORIGIN = 'https://fleekauthority.com';
let cachedTemplate;

function template() {
    if (cachedTemplate) return cachedTemplate;
    cachedTemplate = readFileSync(join(process.cwd(), 'dist', 'index.html'), 'utf8');
    return cachedTemplate;
}

export function resetTemplateCache() {
    cachedTemplate = undefined;
}

function originFor(req) {
    if (process.env.PUBLIC_SITE_URL) return process.env.PUBLIC_SITE_URL.replace(/\/$/, '');
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    const protocol = req.headers['x-forwarded-proto'] || (host?.includes('localhost') ? 'http' : 'https');
    return host ? `${protocol}://${host}` : FALLBACK_ORIGIN;
}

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
    const canonical = new URL(meta.canonical, origin).href;
    const image = meta.image ? new URL(meta.image, origin).href : `${origin}/og.jpg`;
    const json = JSON.stringify(meta.structuredData).replace(/</g, '\\u003c');
    const tags = [
        `<title>${escapeHtml(meta.title)}</title>`,
        `<meta name="description" content="${escapeHtml(meta.description)}" />`,
        `<meta name="robots" content="${escapeHtml(meta.robots)}" />`,
        `<link rel="canonical" href="${escapeHtml(canonical)}" />`,
        `<meta property="og:type" content="${meta.ogType || 'website'}" />`,
        '<meta property="og:site_name" content="Fleek Authority" />',
        `<meta property="og:title" content="${escapeHtml(meta.title)}" />`,
        `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
        `<meta property="og:url" content="${escapeHtml(canonical)}" />`,
        '<meta property="og:locale" content="pt_BR" />',
        `<meta property="og:image" content="${escapeHtml(image)}" />`,
        `<meta property="og:image:alt" content="${escapeHtml(meta.imageAlt || '')}" />`,
        '<meta name="twitter:card" content="summary_large_image" />',
        `<meta name="twitter:title" content="${escapeHtml(meta.title)}" />`,
        `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`,
        `<meta name="twitter:image" content="${escapeHtml(image)}" />`,
        `<script id="page-structured-data" type="application/ld+json">${json}</script>`,
    ].join('\n  ');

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

function genericStoreMeta(path, origin) {
    return {
        ...storeHomeMeta([], origin),
        title: STORE_HOME_TITLE,
        description: STORE_HOME_DESCRIPTION,
        canonical: path,
        robots: STORE_ROBOTS,
    };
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

    const origin = originFor(req);
    const handle = typeof req.query?.handle === 'string' ? req.query.handle : '';
    let meta;
    let status = 200;
    let cacheable = true;

    try {
        if (!handle) {
            const { value, stale } = await getProducts();
            meta = storeHomeMeta(value, origin);
            cacheable = !stale;
        } else if (!isValidProductKey(handle)) {
            status = 404;
        } else {
            const { value, stale } = await getProduct(handle);
            meta = productPageMeta(value, origin);
            cacheable = !stale;
        }
    } catch (error) {
        if (error?.code === 'NOT_FOUND') status = 404;
        else cacheable = false;
    }

    if (status === 404) {
        meta = { ...genericStoreMeta(`${STORE_PATH}/${handle}`, origin), title: 'Peça não encontrada | Fleek Authority', robots: 'noindex, nofollow' };
        cacheable = false;
    } else if (!meta) {
        meta = genericStoreMeta(handle ? `${STORE_PATH}/${handle}` : STORE_PATH, origin);
    }

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', cacheable
        ? 'public, max-age=0, s-maxage=60, stale-while-revalidate=300'
        : 'no-store');
    return res.status(status).send(req.method === 'HEAD' ? '' : injectHead(html, meta, origin));
}
