import { crc32, deflateSync, inflateSync } from 'node:zlib';

/**
 * The little of PNG that api/store-photo.js needs, without an image library:
 * read one 8-bit RGB or RGBA picture, lay it over a flat color, write it back.
 */

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_PIXELS = 4_000_000;
const CHANNELS = { 2: 3, 6: 4 }; // color type → bytes per pixel

/** The PNG predictor: whichever of left, above or above-left is closest to their gradient. */
function paeth(left, above, corner) {
    const estimate = left + above - corner;
    const toLeft = Math.abs(estimate - left);
    const toAbove = Math.abs(estimate - above);
    const toCorner = Math.abs(estimate - corner);
    if (toLeft <= toAbove && toLeft <= toCorner) return left;
    return toAbove <= toCorner ? above : corner;
}

/** @returns {{ width: number, height: number, channels: 3|4, pixels: Buffer }} */
export function decodePng(file) {
    if (!file.subarray(0, 8).equals(SIGNATURE)) throw new Error('Not a PNG');
    let header;
    const parts = [];
    for (let offset = 8; offset + 8 <= file.length;) {
        const length = file.readUInt32BE(offset);
        const type = file.toString('latin1', offset + 4, offset + 8);
        const data = file.subarray(offset + 8, offset + 8 + length);
        if (type === 'IHDR') header = data;
        if (type === 'IDAT') parts.push(data);
        if (type === 'IEND') break;
        offset += length + 12;
    }
    if (!header || header.length < 13) throw new Error('PNG without a header');
    const width = header.readUInt32BE(0);
    const height = header.readUInt32BE(4);
    const channels = CHANNELS[header[9]];
    if (header[8] !== 8 || !channels || header[12] !== 0) throw new Error('Unsupported PNG format');
    if (width * height > MAX_PIXELS) throw new Error('PNG too large');

    const stride = width * channels;
    const packed = inflateSync(Buffer.concat(parts), { maxOutputLength: (stride + 1) * height });
    if (packed.length !== (stride + 1) * height) throw new Error('PNG with missing rows');
    const pixels = Buffer.alloc(stride * height);
    for (let y = 0; y < height; y += 1) {
        const filter = packed[y * (stride + 1)];
        for (let x = 0; x < stride; x += 1) {
            const at = y * stride + x;
            const left = x >= channels ? pixels[at - channels] : 0;
            const above = y > 0 ? pixels[at - stride] : 0;
            const corner = x >= channels && y > 0 ? pixels[at - stride - channels] : 0;
            const guess = [0, left, above, (left + above) >> 1, paeth(left, above, corner)][filter];
            pixels[at] = packed[y * (stride + 1) + 1 + x] + guess;
        }
    }
    return { width, height, channels, pixels };
}

/**
 * Lays a picture over a flat canvas: centered from side to side, from the top
 * down, cropped where it does not fit. Transparency shows the canvas.
 */
export function placeOnCanvas(picture, { width, height, background }) {
    const canvas = Buffer.alloc(width * height * 3);
    for (let at = 0; at < canvas.length; at += 3) canvas.set(background, at);
    const shift = Math.round((width - picture.width) / 2);
    for (let y = 0; y < Math.min(height, picture.height); y += 1) {
        for (let x = Math.max(0, -shift); x < Math.min(picture.width, width - shift); x += 1) {
            const from = (y * picture.width + x) * picture.channels;
            const to = (y * width + x + shift) * 3;
            const alpha = picture.channels === 4 ? picture.pixels[from + 3] / 255 : 1;
            for (let channel = 0; channel < 3; channel += 1) {
                canvas[to + channel] = Math.round(picture.pixels[from + channel] * alpha + background[channel] * (1 - alpha));
            }
        }
    }
    return { width, height, channels: 3, pixels: canvas };
}

function chunk(type, data) {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const check = Buffer.alloc(4);
    check.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, check]);
}

/** Writes RGB pixels as a PNG, every row with the Paeth filter (the best single one for photos). */
export function encodePng({ width, height, pixels }) {
    const stride = width * 3;
    const packed = Buffer.alloc((stride + 1) * height);
    for (let y = 0; y < height; y += 1) {
        packed[y * (stride + 1)] = 4;
        for (let x = 0; x < stride; x += 1) {
            const at = y * stride + x;
            const left = x >= 3 ? pixels[at - 3] : 0;
            const above = y > 0 ? pixels[at - stride] : 0;
            const corner = x >= 3 && y > 0 ? pixels[at - stride - 3] : 0;
            packed[y * (stride + 1) + 1 + x] = pixels[at] - paeth(left, above, corner);
        }
    }
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header.set([8, 2, 0, 0, 0], 8);
    return Buffer.concat([
        SIGNATURE,
        chunk('IHDR', header),
        chunk('IDAT', deflateSync(packed, { level: 9 })),
        chunk('IEND', Buffer.alloc(0)),
    ]);
}
