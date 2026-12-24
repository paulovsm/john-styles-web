import { getProduct } from './_storefront.js';
import { decodePng, encodePng, placeOnCanvas } from './_png.js';
import { defaultColor, imageForColor } from '../src/storefront/catalog.js';
import { SHARE_IMAGE } from '../src/storefront/seo.js';

/**
 * GET /loja/:handle/foto.png — the photo of a piece for link previews (WhatsApp,
 * Instagram, LinkedIn).
 *
 * The catalog photos are cut out, and what lies under their transparency is
 * black. An app that ignores the transparency shows a black shirt on black. This
 * is the same photo, unretouched, over the light frame the store uses. Without
 * one, the preview gets the brand image.
 */

const FRAME = [238, 241, 240]; // --c-subtle, #EEF1F0
const TIMEOUT_MS = 4_000;
const MAX_BYTES = 3_000_000;

/** Photo address → finished image. Grows with the catalog, never with the requests. */
const made = new Map();

export function clearSharePhotos() {
    made.clear();
}

/** The CDN's 480 px wide rendition: 630 of its 720 rows fit, from head to hip. */
function renditionOf(photo) {
    const address = new URL(photo.src.replace(/-\d+-\d+\.\w+$/, '-480-0.png'));
    if (!address.hostname.endsWith('.mitiendanube.com')) throw new Error('Photo outside the store CDN');
    return address.href;
}

async function makeShareImage(source) {
    const response = await fetch(source, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`Photo answered ${response.status}`);
    const file = Buffer.from(await response.arrayBuffer());
    if (file.length > MAX_BYTES) throw new Error('Photo too heavy');
    return encodePng(placeOnCanvas(decodePng(file), { ...SHARE_IMAGE, background: FRAME }));
}

export default async function handler(req, res) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD');
        return res.status(405).send('Method not allowed');
    }
    try {
        const { value: product } = await getProduct(String(req.query?.handle || ''));
        const photo = imageForColor(product, defaultColor(product));
        if (!photo) throw new Error('Piece without a photo');
        const source = renditionOf(photo);
        if (!made.has(source)) made.set(source, await makeShareImage(source));
        res.setHeader('Content-Type', 'image/png');
        res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800');
        return res.status(200).send(req.method === 'HEAD' ? '' : made.get(source));
    } catch (error) {
        console.warn('Share photo not available:', error?.message);
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Location', '/og.jpg');
        return res.status(302).send('');
    }
}
