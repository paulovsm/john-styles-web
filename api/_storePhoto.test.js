import { deflateSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decodePng, encodePng, placeOnCanvas } from './_png.js';
import { clearStorefrontCache } from './_storefront.js';
import handler, { clearSharePhotos } from './store-photo.js';
import { rawModal } from '../src/storefront/__fixtures__/storefront.js';

const FRAME = [238, 241, 240];
const BLACK = [0, 0, 0, 255];
const CLEAR = [0, 0, 0, 0];

/** An RGBA picture as a PNG file, each row written with the filter asked for. */
function pngOf(rows, filters = rows.map(() => 0)) {
    const width = rows[0].length;
    const raw = rows.map((row) => row.flat());
    const packed = raw.map((row, y) => [filters[y], ...row.map((value, x) => {
        const left = x >= 4 ? row[x - 4] : 0;
        const above = y > 0 ? raw[y - 1][x] : 0;
        const corner = x >= 4 && y > 0 ? raw[y - 1][x - 4] : 0;
        const p = left + above - corner;
        const nearest = [left, above, corner].reduce((best, next) => (Math.abs(p - next) < Math.abs(p - best) ? next : best));
        const guess = [0, left, above, (left + above) >> 1, nearest][filters[y]];
        return (value - guess) & 0xff;
    })]).flat();
    const chunk = (type, data) => {
        const length = Buffer.alloc(4);
        length.writeUInt32BE(data.length);
        return Buffer.concat([length, Buffer.from(type), data, Buffer.alloc(4)]);
    };
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(rows.length, 4);
    header.set([8, 6, 0, 0, 0], 8);
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.from(packed))), chunk('IEND', Buffer.alloc(0)),
    ]);
}
const pixel = ({ width, channels, pixels }, x, y) => [...pixels.subarray((y * width + x) * channels, (y * width + x) * channels + channels)];

describe('the little of PNG the store needs', () => {
    it('reads every row filter', () => {
        const row = [[10, 200, 30, 255], [250, 3, 99, 128], [7, 7, 7, 0]];
        const rows = [0, 1, 2, 3, 4].map((shift) => row.map((color) => color.map((value) => (value + shift * 41) % 256)));
        expect([...decodePng(pngOf(rows, [0, 1, 2, 3, 4])).pixels]).toEqual(rows.flat(2));
    });

    it('reads back what it writes', () => {
        const pixels = Buffer.from(Array.from({ length: 5 * 4 * 3 }, (_, index) => (index * 37) % 256));
        const picture = decodePng(encodePng({ width: 5, height: 4, pixels }));
        expect(picture).toMatchObject({ width: 5, height: 4, channels: 3 });
        expect(picture.pixels.equals(pixels)).toBe(true);
    });

    it('refuses what it does not understand', () => {
        expect(() => decodePng(Buffer.from('not a picture at all'))).toThrow('Not a PNG');
        expect(() => decodePng(pngOf([[BLACK]]).fill(16, 24, 25))).toThrow('Unsupported');
    });

    it('shows the light frame through the transparency, not the black under it', () => {
        const picture = decodePng(pngOf([[CLEAR, BLACK, [0, 0, 0, 128]]]));
        const canvas = placeOnCanvas(picture, { width: 5, height: 2, background: FRAME });
        expect(pixel(canvas, 1, 0)).toEqual(FRAME);
        expect(pixel(canvas, 2, 0)).toEqual([0, 0, 0]);
        expect(pixel(canvas, 3, 0)).toEqual([119, 120, 120]);
        expect(pixel(canvas, 0, 1)).toEqual(FRAME);
    });
});

describe('GET /loja/:handle/foto.png', () => {
    const photo = pngOf([[BLACK, CLEAR]]);
    let photoRequests;

    const open = async (handle = rawModal.handle, method = 'GET') => {
        const res = {
            headers: {},
            setHeader(key, value) { this.headers[key] = value; },
            status(code) { this.code = code; return this; },
            send(body) { this.body = body; return this; },
        };
        await handler({ method, query: { handle } }, res);
        return res;
    };

    beforeEach(() => {
        photoRequests = [];
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.stubGlobal('fetch', vi.fn(async (url) => {
            if (url.includes('/products?')) return { ok: true, status: 200, json: async () => ({ data: [rawModal], pagination: { total_pages: 1 } }) };
            photoRequests.push(url);
            return { ok: true, status: 200, arrayBuffer: async () => photo };
        }));
    });

    afterEach(() => {
        clearStorefrontCache();
        clearSharePhotos();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('answers the piece over the light frame, at the size link previews expect', async () => {
        const res = await open();
        expect(res.code).toBe(200);
        expect(res.headers['Content-Type']).toBe('image/png');
        expect(photoRequests).toEqual([expect.stringMatching(/^https:\/\/[\w-]+\.mitiendanube\.com\/.*-480-0\.png$/)]);
        const picture = decodePng(res.body);
        expect(picture).toMatchObject({ width: 1200, height: 630 });
        expect(pixel(picture, 0, 0)).toEqual(FRAME);
    });

    it('makes each photo once, however many times it is asked for', async () => {
        await open();
        await open();
        expect(photoRequests).toHaveLength(1);
    });

    it('falls back to the brand image when there is no piece or no photo', async () => {
        vi.stubGlobal('fetch', vi.fn(async (url) => (url.includes('/products?')
            ? { ok: true, status: 200, json: async () => ({ data: [rawModal], pagination: { total_pages: 1 } }) }
            : { ok: false, status: 403 })));
        for (const handle of [rawModal.handle, 'nao-existe']) {
            const res = await open(handle);
            expect(res.code).toBe(302);
            expect(res.headers).toMatchObject({ Location: '/og.jpg', 'Cache-Control': 'no-store' });
        }
        expect((await open(rawModal.handle, 'POST')).code).toBe(405);
    });
});
