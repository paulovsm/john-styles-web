import { describe, expect, it } from 'vitest';
import {
    decodeEntities,
    defaultSelection,
    findVariant,
    galleryFor,
    imageSources,
    normalizeProduct,
    formatComposition,
    parseDescription,
    purchasableColors,
    shortProductName,
} from './catalog';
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

    it('lifts composition out of the description and drops internal codes', () => {
        expect(modal.composition).toBe('91% modal, 9% elastano');
        expect(modal.description.join(' ')).not.toMatch(/C[óo]digo do produto|Ref:/);
        expect(modal.description.length).toBeGreaterThan(0);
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

describe('gallery and selection', () => {
    const polo = normalizeProduct(rawPolo);

    it('puts the chosen color first and leaves out colors with no stock', () => {
        const gallery = galleryFor(polo, 'Preto');
        expect(gallery[0].src).toMatch(/preta-frente/);
        expect(gallery.some((image) => /branca/.test(image.src))).toBe(false);
        expect(gallery.some((image) => /\/verde-f600534a/.test(image.src))).toBe(false);
        // Images not tied to a color (back, detail) stay.
        expect(gallery.some((image) => /preta-verso/.test(image.src))).toBe(true);
    });

    it('defaults to the first purchasable color and a size in stock in it', () => {
        const selection = defaultSelection(polo);
        expect(findVariant(polo, selection.color, selection.size).available).toBe(true);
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
    it('builds WebP renditions from the Nuvemshop size suffix', () => {
        const { src, srcSet } = imageSources('https://cdn/x/foto-1024-1024.png', 550);
        expect(src).toBe('https://cdn/x/foto-1024-1024.webp');
        expect(srcSet).toBe('https://cdn/x/foto-320-0.webp 320w, https://cdn/x/foto-480-0.webp 480w, https://cdn/x/foto-1024-1024.webp 550w');
    });

    it('leaves unknown URLs untouched', () => {
        expect(imageSources('https://cdn/x/foto.png', 550)).toEqual({ src: 'https://cdn/x/foto.png', srcSet: '' });
    });
});

describe('one text format for every piece', () => {
    it('writes compositions the same way without touching the numbers', () => {
        expect(formatComposition('93%algodão egípcio / 7 % Elastano.')).toBe('93% algodão egípcio, 7% elastano');
        expect(formatComposition('95% Pima e 5% elastano')).toBe('95% Pima, 5% elastano');
        expect(formatComposition('92,5% modal; 7,5% elastano')).toBe('92,5% modal, 7,5% elastano');
    });

    it('separates sentences the editor glued together', () => {
        expect(parseDescription('<p>Trabalha por você.Funciona no escritório.</p>').paragraphs)
            .toEqual(['Trabalha por você. Funciona no escritório.']);
    });
});
