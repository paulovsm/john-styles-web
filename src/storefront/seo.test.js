import { describe, expect, it } from 'vitest';
import { rawEgyptian, rawModal, rawPolo } from './__fixtures__/storefront.js';
import { normalizeProduct } from './catalog.js';
import { STORE_HOME_TITLE, productPageMeta, productSchema, productTitle, storeHomeMeta, storeUnavailableMeta } from './seo.js';

const [egyptian, modal, polo] = [rawEgyptian, rawModal, rawPolo].map(normalizeProduct);

describe('titles for search', () => {
    it('say the clothes are for men and for work, in a length search engines show', () => {
        [STORE_HOME_TITLE, ...[egyptian, modal, polo].map(productTitle)].forEach((title) => {
            expect(title).toMatch(/masculina/i);
            expect(title.length).toBeLessThanOrEqual(65);
        });
    });

    it('use the panel name for a product the team has not described yet', () => {
        expect(productTitle({ ...modal, id: 1, fullName: 'Calça Chino Masculina' })).toBe('Calça Chino Masculina | Fleek Authority');
    });
});

describe('structured data of a product', () => {
    it('gives every color and size its own photo, link, price and stock', () => {
        const group = productSchema(egyptian);
        expect(group).toMatchObject({
            '@type': 'ProductGroup',
            productGroupID: String(egyptian.id),
            url: `https://fleekauthority.com/loja/${egyptian.handle}`,
            variesBy: ['https://schema.org/color', 'https://schema.org/size'],
        });
        expect(new Set(group.hasVariant.map((variant) => variant.sku)).size).toBe(group.hasVariant.length);
        group.hasVariant.forEach((variant) => {
            const source = egyptian.variants.find((entry) => entry.color === variant.color && entry.size === variant.size);
            expect(variant.image.length).toBeGreaterThan(0);
            expect(variant.offers).toMatchObject({
                url: `${group.url}?variante=${source.id}`,
                price: source.price.toFixed(2),
                priceCurrency: 'BRL',
                availability: `https://schema.org/${source.available ? 'InStock' : 'OutOfStock'}`,
            });
        });
    });

    it('leaves out colors the store does not sell', () => {
        const colors = new Set(productSchema(modal).hasVariant.map((variant) => variant.color));
        expect([...colors].sort()).toEqual(['Azul Marinho', 'Preto']);
    });

    it('states the composition the partners decided', () => {
        expect(productSchema(egyptian).material).toBe('93% algodão egípcio, 7% elastano');
        expect(productSchema(polo).material).toBe('95% algodão Pima, 5% elastano');
    });

    it('says who it is for only when the panel does', () => {
        expect(productSchema(modal).audience).toEqual({ '@type': 'PeopleAudience', suggestedGender: 'male', suggestedMinAge: 13 });
        expect(productSchema({ ...modal, gender: null })).not.toHaveProperty('audience');
    });

    it('invents no rating, barcode or price validity', () => {
        expect(JSON.stringify(productPageMeta(modal))).not.toMatch(/aggregateRating|gtin|mpn|priceValidUntil/);
    });
});

describe('image for link previews', () => {
    it('is the piece over the light frame when the photo is cut out', () => {
        const cutOut = { ...modal, images: modal.images.map((image) => ({ ...image, src: image.src.replace(/\.\w+$/, '.png') })) };
        expect(productPageMeta(cutOut).image).toBe(`/loja/${modal.handle}/foto.png`);
    });

    it('is the photo itself when it has a background of its own, and the brand image without one', () => {
        const solid = { ...modal, images: modal.images.map((image) => ({ ...image, src: image.src.replace(/\.\w+$/, '.jpg') })) };
        expect(productPageMeta(solid).image).toMatch(/^https:.*-1024-1024\.webp$/);
        expect(productPageMeta({ ...modal, images: [] }).image).toBe('/og.jpg');
        expect(storeHomeMeta().image).toBe('/og.jpg');
    });
});

describe('while the store does not answer', () => {
    it('keeps the official address of the page and shows no piece', () => {
        const meta = storeUnavailableMeta(modal.handle);
        expect(meta.canonical).toBe(`https://fleekauthority.com/loja/${modal.handle}`);
        expect(storeUnavailableMeta('').canonical).toBe('https://fleekauthority.com/loja');
        expect(JSON.stringify(meta)).not.toMatch(/ProductGroup|Offer|ItemList/);
    });
});
