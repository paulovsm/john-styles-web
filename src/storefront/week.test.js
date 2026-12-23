import { describe, expect, it } from 'vitest';
import { normalizeProduct } from './catalog';
import {
    buildSingle, buildWeek, choicesForDay, optionsForSize, productsForSize, sizesInStock, swapDay, weekToLines, weekTotal,
} from './week';
import { rawEgyptian, rawModal, rawPolo } from './__fixtures__/storefront';

const products = [rawEgyptian, rawModal, rawPolo].map(normalizeProduct);
const stockOf = (variantId) => products.flatMap((product) => product.variants).find((variant) => variant.id === variantId).stock;

describe('buildWeek with real stock', () => {
    it('lists only sizes with something to sell', () => {
        // XG exists only in the modal, with zero stock.
        expect(sizesInStock(products)).toEqual(['P', 'M', 'G', 'GG']);
    });

    it('never plans more units of a variant than exist', () => {
        for (const size of sizesInStock(products)) {
            const { days } = buildWeek(products, size, 5);
            for (const line of weekToLines(days)) {
                expect(line.quantity).toBeLessThanOrEqual(stockOf(line.variantId));
            }
        }
    });

    it('fills five days in M and varies the product', () => {
        const { days, filled } = buildWeek(products, 'M', 5);
        expect(filled).toBe(5);
        expect(new Set(days.map((day) => day.option.product.id)).size).toBe(3);
    });

    it('reports the shortfall in P instead of hiding it', () => {
        // Only the egyptian has P in stock: black 1 + navy 1.
        const { days, filled } = buildWeek(products, 'P', 5);
        expect(filled).toBe(2);
        expect(days.filter((day) => !day.option)).toHaveLength(3);
    });

    it('totals real prices only', () => {
        const { days } = buildWeek(products, 'G', 3);
        const expected = days.reduce((sum, day) => sum + day.option.variant.price, 0);
        expect(weekTotal(days)).toBeCloseTo(expected);
    });

    it('is deterministic', () => {
        expect(weekToLines(buildWeek(products, 'G', 5).days)).toEqual(weekToLines(buildWeek(products, 'G', 5).days));
    });
});

describe('swapping a day', () => {
    it('refuses a swap that would exceed stock', () => {
        const { days } = buildWeek(products, 'M', 5);
        const options = optionsForSize(products, 'M');
        // Navy polo M has a single unit: putting it on two days must fail.
        const polo = options.find((option) => option.product.id === 234301903 && option.variant.color === 'Azul Marinho');
        const once = swapDay(days, 0, polo);
        const twice = swapDay(once, 1, polo);
        expect(once[0].option).toBe(polo);
        expect(twice).toBe(once);
        expect(choicesForDay(once, 1, options)).not.toContain(polo);
    });
});

describe('a single piece', () => {
    const EGYPTIAN = 212447909;
    const MODAL = 234304597;
    const POLO = 234301903;

    it('lists only the products with stock in the size', () => {
        expect(productsForSize(products, 'P').map((product) => product.id)).toEqual([EGYPTIAN]);
        expect(productsForSize(products, 'M').map((product) => product.id)).toEqual([EGYPTIAN, MODAL, POLO]);
    });

    it('plans one unit of the chosen product, preferring black, at its real price', () => {
        const { days, filled } = buildSingle(products, 'M', POLO);
        expect(filled).toBe(1);
        expect(days).toHaveLength(1);
        expect(days[0].option.product.id).toBe(POLO);
        expect(days[0].option.variant.color).toBe('Preto');
        expect(weekToLines(days)).toEqual([{ productId: POLO, variantId: days[0].option.variant.id, quantity: 1 }]);
        expect(weekTotal(days)).toBe(days[0].option.variant.price);
    });

    it('falls back to the color in stock when black is out', () => {
        // Egyptian M: black is sold out, navy has 3.
        expect(buildSingle(products, 'M', EGYPTIAN).days[0].option.variant.color).toBe('Azul Marinho');
    });

    it('leaves the slot empty instead of inventing stock', () => {
        const { days, filled } = buildSingle(products, 'P', MODAL);
        expect(filled).toBe(0);
        expect(days[0].option).toBeNull();
        expect(weekToLines(days)).toEqual([]);
    });
});
