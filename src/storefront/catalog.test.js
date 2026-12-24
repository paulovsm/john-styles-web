import { describe, expect, it, vi } from 'vitest';
import {
    decodeEntities,
    defaultColor,
    findVariant,
    galleryFor,
    imageForColor,
    imageSources,
    normalizeProduct,
    formatComposition,
    parseDescription,
    purchasableColors,
    shortProductName,
} from './catalog';
import { PRODUCT_EDITORIAL, photoAlt } from './config';
import { rawEgyptian, rawModal, rawPolo } from './__fixtures__/storefront';

describe('normalizeProduct (real Storefront answers)', () => {
    const modal = normalizeProduct(rawModal);

    it('keeps id, handle and a short name', () => {
        expect(modal.id).toBe(234304597);
        expect(modal.handle).toBe('camiseta-tech-modal-trabalho');
        expect(modal.name).toBe('Camiseta Tech Modal Masculina');
    });

    it('maps color and size from the attribute order', () => {
        expect(modal.attributes).toEqual({ color: 'Cor', size: 'Tamanho' });
        const variant = modal.variants.find((entry) => entry.id === 1029647678);
        expect(variant).toMatchObject({ color: 'Azul Marinho', size: 'M', price: 139.9, stock: 1, available: true, lowStock: true });
    });

    it('never shows a struck price when compare_at equals price', () => {
        expect(modal.variants.every((variant) => variant.compareAtPrice === null)).toBe(true);
    });

    it('marks zero-stock variants unavailable and colors without stock as not purchasable', () => {
        expect(modal.variants.find((entry) => entry.color === 'Azul Royal' && entry.size === 'M').available).toBe(false);
        expect(purchasableColors(modal).map((color) => color.name)).toEqual(['Azul Marinho', 'Preto']);
    });

    it('orders sizes P → XG regardless of variant order', () => {
        expect(modal.sizes).toEqual(['P', 'M', 'G', 'GG', 'XG']);
    });

    it.each([rawEgyptian, rawModal, rawPolo])('tells about the piece in the store\'s own words, not the panel\'s: $handle', (raw) => {
        const { title, paragraphs } = PRODUCT_EDITORIAL[raw.id].about;
        const product = normalizeProduct(raw);
        expect(product.descriptionTitle).toBe(title);
        expect(product.description).toEqual(paragraphs);
        // The figures live in "Composição" alone.
        expect([title, ...paragraphs].join(' ')).not.toMatch(/\d/);
    });

    it('a piece without a text of ours shows the panel\'s, minus the composition line and internal codes', () => {
        const { descriptionTitle, description } = normalizeProduct({ ...rawModal, id: 999 });
        expect(descriptionTitle).toBeNull();
        expect(description[0]).toMatch(/^Parece básica\./);
        expect(description.join(' ')).not.toMatch(/Composição|C[óo]digo do produto|Ref:/);
    });

    it('shows the composition the partners decided, whatever the panel still says', () => {
        expect(rawEgyptian.description).toMatch(/100% algod/);
        expect(normalizeProduct(rawEgyptian).composition).toBe('93% algodão egípcio, 7% elastano');
        expect(rawPolo.description).toMatch(/97% algod/);
        expect(normalizeProduct(rawPolo).composition).toBe('95% algodão Pima, 5% elastano');
        expect(modal.composition).toBe('91% modal, 9% elastano');
    });

    it('goes back to the panel as soon as the panel states other figures', () => {
        const withComposition = (raw, text) => ({ ...raw, description: `<p>Composição: ${text}</p>` });
        // The label says something else and Guilherme had the panel corrected.
        expect(normalizeProduct(withComposition(rawEgyptian, '94% algodão egípcio, 6% elastano')).composition)
            .toBe('94% algodão egípcio, 6% elastano');
        // Rewording the outdated line does not bring the outdated figure back.
        expect(normalizeProduct(withComposition(rawEgyptian, '100% algodão')).composition).toBe('93% algodão egípcio, 7% elastano');
        expect(normalizeProduct({ ...rawPolo, description: '' }).composition).toBe('95% algodão Pima, 5% elastano');
    });

    it('a product without a decision keeps the composition of its own description', () => {
        const raw = { ...rawModal, id: 999, description: '<p>Composição: 60% linho / 40% algodão.</p>' };
        expect(normalizeProduct(raw).composition).toBe('60% linho, 40% algodão');
    });

    it('does not read sizes as colors when the product has no color attribute', () => {
        const raw = {
            ...rawModal,
            id: 999,
            attributes: ['Tamanho'],
            images: [{ id: 1, src: 'https://cdn/x/foto-1024-1024.png' }],
            variants: [{ ...rawModal.variants[1], image_id: null, values: ['M'] }],
        };
        const product = normalizeProduct(raw);
        expect(product.colors).toEqual([]);
        expect(product.sizes).toEqual(['M']);
        expect(findVariant(product, defaultColor(product), 'M').available).toBe(true);
    });

    it('reads a size under another name, whatever the order', () => {
        const raw = { ...rawModal, id: 999, attributes: ['Numeração', 'Cor'], variants: [{ ...rawModal.variants[1], values: ['40', 'Preto'] }] };
        expect(normalizeProduct(raw).variants[0]).toMatchObject({ color: 'Preto', size: '40' });
    });

    it('leaves out a product whose variants differ by something the page cannot ask', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const variant = (id, sleeve) => ({ ...rawModal.variants[1], id, values: ['Preto', 'M', sleeve] });
        const raw = { ...rawModal, id: 999, attributes: ['Cor', 'Tamanho', 'Manga'], variants: [variant(1, 'Curta'), variant(2, 'Longa')] };
        expect(normalizeProduct(raw)).toBeNull();
        expect(warn).toHaveBeenCalledOnce();
        warn.mockRestore();
    });

    it('uses only real prices for the price range', () => {
        expect(modal.priceMin).toBe(139.9);
        expect(normalizeProduct(rawPolo).priceMin).toBe(249.99);
    });

    it('treats unmanaged stock as always available', () => {
        const raw = { ...rawModal, variants: [{ ...rawModal.variants[0], stock_management: false, stock: null }] };
        const product = normalizeProduct(raw);
        expect(product.variants[0]).toMatchObject({ stock: null, available: true, lowStock: false });
    });

    it('applies a promotional price only when it is lower', () => {
        const raw = { ...rawModal, variants: [{ ...rawModal.variants[1], promotional_price: '119.90' }] };
        const variant = normalizeProduct(raw).variants[0];
        expect(variant.price).toBe(119.9);
        expect(variant.compareAtPrice).toBe(139.9);
    });

    it('rejects unpublished products and products without variants', () => {
        expect(normalizeProduct({ ...rawModal, published: false })).toBeNull();
        expect(normalizeProduct({ ...rawModal, variants: [] })).toBeNull();
        expect(normalizeProduct(null)).toBeNull();
    });

    it('a variant without a price is never available', () => {
        const raw = { ...rawModal, variants: [{ ...rawModal.variants[1], price: null }] };
        expect(normalizeProduct(raw).variants[0].available).toBe(false);
    });
});

describe('photos and colors', () => {
    const polo = normalizeProduct(rawPolo);
    const modal = normalizeProduct(rawModal);
    const files = (images) => images.map((image) => image.src.match(/products\/(.+?)-transparente|products\/(.+?)-[0-9a-f]{18,}/)?.slice(1).find(Boolean));

    it('shows only the photos of the chosen color, front first', () => {
        expect(files(galleryFor(polo, 'Preto'))).toEqual(['polo-pima-07', 'polo-pima-31']);
        expect(files(galleryFor(polo, 'Azul Marinho'))).toEqual(['polo-pima-08', 'polo-pima-29']);
        expect(files(galleryFor(modal, 'Preto'))).toEqual(['tech-modal-07', 'tech-modal-10']);
        expect(files(galleryFor(modal, 'Azul Marinho'))).toEqual(['tech-modal-11', 'tech-modal-12']);
    });

    it('every color in stock has its own front photo', () => {
        for (const raw of [rawEgyptian, rawModal, rawPolo]) {
            const product = normalizeProduct(raw);
            for (const color of purchasableColors(product)) {
                expect(imageForColor(product, color.name), `${product.name} ${color.name}`)
                    .toMatchObject({ color: color.name, view: 'frente' });
            }
        }
    });

    it('a tie made in the panel wins over the map in the config', () => {
        const front = rawPolo.images[0];
        const raw = {
            ...rawPolo,
            variants: rawPolo.variants.map((variant) => (
                variant.values[0] === 'Verde Escuro' ? { ...variant, image_id: front.id } : variant
            )),
        };
        const product = normalizeProduct(raw);
        expect(imageForColor(product, 'Verde Escuro').id).toBe(front.id);
        expect(galleryFor(product, 'Preto').some((image) => image.id === front.id)).toBe(false);
    });

    it('a photo tied to more than one color is shown for all of them, after the own ones', () => {
        const detail = { id: 77, src: 'https://cdn/x/etiqueta-1024-1024.png' };
        const raw = {
            ...rawPolo,
            images: [detail, ...rawPolo.images],
            variants: rawPolo.variants.map((variant) => ({ ...variant, image_id: detail.id })),
        };
        const gallery = galleryFor(normalizeProduct(raw), 'Preto');
        expect(gallery.at(-1)).toMatchObject({ id: 77, color: null });
        expect(gallery).toHaveLength(3);
    });

    it('names the color and the side in the alt text, never a color it does not know', () => {
        const [front, back] = galleryFor(modal, 'Preto');
        expect(photoAlt(modal, front)).toBe('Camiseta Tech Modal em preto, frente');
        expect(photoAlt(modal, back)).toBe('Camiseta Tech Modal em preto, costas');
        expect(photoAlt(modal, { color: null, view: null })).toBe('Camiseta Tech Modal');
        expect(photoAlt(modal, { alt: 'Texto do painel', color: 'Preto' })).toBe('Texto do painel');
    });

    it('a color without photos falls back to a photo that still says its real color', () => {
        const [image] = galleryFor(modal, 'Azul Royal');
        expect(photoAlt(modal, image)).toBe('Camiseta Tech Modal em preto, frente');
    });

    it('opens in the first color with stock', () => {
        expect(defaultColor(polo)).toBe('Azul Marinho');
        expect(polo.colors.find((color) => color.name === defaultColor(polo)).available).toBe(true);
    });

    it('egyptian: black M is sold out, navy M is not', () => {
        const egyptian = normalizeProduct(rawEgyptian);
        expect(findVariant(egyptian, 'Preto', 'M').available).toBe(false);
        expect(findVariant(egyptian, 'Azul Marinho', 'M').available).toBe(true);
    });
});

describe('text helpers', () => {
    it('decodes the entities the admin editor produces', () => {
        expect(decodeEntities('algod&atilde;o eg&iacute;pcio &amp; mais&nbsp;&#8211;')).toBe('algodão egípcio & mais –');
    });

    it('splits paragraphs and strips markup', () => {
        const parsed = parseDescription('<p style="x"><b>Oi</b></p><p>&nbsp;</p><p>Composição: 100% algodão.</p><script>x</script>');
        expect(parsed.paragraphs).toEqual(['Oi', 'x']);
        expect(parsed.composition).toBe('100% algodão');
    });

    it('cuts a reference glued to the previous sentence', () => {
        expect(parseDescription('<p>Composição: 91% modal.Código do produto: Ref: 123</p>').composition).toBe('91% modal');
    });

    it('short name is the part before the pipe', () => {
        expect(shortProductName('Polo Piquet | Essencial')).toBe('Polo Piquet');
    });
});

describe('imageSources', () => {
    it('builds WebP renditions and never claims more pixels than the file has', () => {
        // The largest rendition of a 2000 px photo is 1024 px wide.
        const { src, srcSet, thumb } = imageSources('https://cdn/x/foto-1024-1024.png', 2000);
        expect(src).toBe('https://cdn/x/foto-1024-1024.webp');
        expect(thumb).toBe('https://cdn/x/foto-240-0.webp');
        expect(srcSet.split(', ')).toEqual([
            'https://cdn/x/foto-240-0.webp 240w',
            'https://cdn/x/foto-320-0.webp 320w',
            'https://cdn/x/foto-480-0.webp 480w',
            'https://cdn/x/foto-640-0.webp 640w',
            'https://cdn/x/foto-1024-1024.webp 1024w',
        ]);
    });

    it('keeps the real width of a photo smaller than the largest rendition', () => {
        expect(imageSources('https://cdn/x/foto-1024-1024.png', 550).srcSet.split(', ').at(-1))
            .toBe('https://cdn/x/foto-1024-1024.webp 550w');
    });

    it('leaves unknown URLs untouched', () => {
        const src = 'https://cdn/x/foto.png';
        expect(imageSources(src, 550)).toEqual({ src, srcSet: '', thumb: src });
    });
});

describe('one text format for every piece', () => {
    it('writes compositions the same way without touching the numbers', () => {
        expect(formatComposition('93%algodão egípcio / 7 % Elastano.')).toBe('93% algodão egípcio, 7% elastano');
        expect(formatComposition('95% Pima e 5% elastano')).toBe('95% Pima, 5% elastano');
        expect(formatComposition('92,5% modal; 7,5% elastano')).toBe('92,5% modal, 7,5% elastano');
        expect(formatComposition('100% algodão, 170 g/m².')).toBe('100% algodão, 170 g/m²');
        expect(formatComposition('Algodão 93%, Elastano 7%')).toBe('Algodão 93%, elastano 7%');
    });

    it('separates sentences the editor glued together', () => {
        expect(parseDescription('<p>Trabalha por você.Funciona no escritório.</p>').paragraphs)
            .toEqual(['Trabalha por você. Funciona no escritório.']);
    });
});
