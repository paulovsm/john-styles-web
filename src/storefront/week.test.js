import { describe, expect, it } from 'vitest';
import { normalizeProduct } from './catalog';
import {
    buildSingle, buildWeek, choicesForDay, optionsForSize, productsForSize, sizesInStock, swapDay, weekToLines, weekTotal,
} from './week';
import { rawEgyptian, rawModal, rawPolo } from './__fixtures__/storefront';

const products = [rawEgyptian, rawModal, rawPolo].map(normalizeProduct);
const stockOf = (variantId) => products.flatMap((product) => product.variants).find((variant) => variant.id === variantId).stock;

const EGYPTIAN = 212447909;
const MODAL = 234304597;
const POLO = 234301903;
const NAMES = { [EGYPTIAN]: 'Egípcio', [MODAL]: 'Modal', [POLO]: 'Polo' };
const describeWeek = ({ days }) => days.map(({ option }) => (
    option ? `${NAMES[option.product.id] ?? option.product.id} ${option.variant.color}` : null
));
/** A product in size M with the given [color, stock] pairs. */
const fakeProduct = (id, colors) => ({
    id,
    name: `Peça ${id}`,
    sizes: ['M'],
    variants: colors.map(([color, stock], index) => ({ id: id * 10 + index, color, size: 'M', available: stock > 0, price: 100, stock })),
});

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

    it('M: varies the piece every day and breaks the navy with the only black in stock', () => {
        // Reported on 24/12: modal, egyptian, black polo, navy egyptian, navy egyptian.
        // Black in M exists only in the polo (one unit), so it goes in the middle.
        const week = buildWeek(products, 'M', 5);
        expect(describeWeek(week)).toEqual([
            'Modal Azul Marinho', 'Egípcio Azul Marinho', 'Polo Preto', 'Egípcio Azul Marinho', 'Polo Azul Marinho',
        ]);
        expect(week).toMatchObject({ filled: 5, repeatsColor: true });
    });

    it('G: alternates black and navy every day, because the stock allows it', () => {
        const week = buildWeek(products, 'G', 5);
        expect(describeWeek(week)).toEqual([
            'Modal Preto', 'Egípcio Azul Marinho', 'Polo Preto', 'Egípcio Azul Marinho', 'Modal Preto',
        ]);
        expect(week).toMatchObject({ filled: 5, repeatsColor: false });
    });

    it('three pieces are three different ones, alternating color when possible', () => {
        const week = buildWeek(products, 'M', 3);
        expect(new Set(week.days.map((day) => day.option.product.id)).size).toBe(3);
        expect(week.repeatsColor).toBe(false);
    });

    it.each(['P', 'M', 'G', 'GG'])('%s: no piece and color, and no model it can avoid, two days in a row', (size) => {
        for (const pieces of [3, 5]) {
            const { days } = buildWeek(products, size, pieces);
            days.slice(1).forEach(({ option }, index) => {
                const previous = days[index].option;
                if (option && previous) expect(option.variant.id).not.toBe(previous.variant.id);
                // P has a single model in stock; everywhere else models never touch.
                if (option && previous && size !== 'P') expect(option.product.id).not.toBe(previous.product.id);
            });
        }
    });

    it('reports the shortfall in P instead of hiding it', () => {
        // Only the egyptian has P in stock: black 1 + navy 1.
        const { days, filled, unitsInStock } = buildWeek(products, 'P', 5);
        expect({ filled, unitsInStock }).toEqual({ filled: 2, unitsInStock: 2 });
        // The empty days are the last ones.
        expect(days.map((day) => Boolean(day.option))).toEqual([true, true, false, false, false]);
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

describe('buildWeek when the stock is awkward', () => {
    it('leaves a day empty before repeating the same piece and color the next day', () => {
        const week = buildWeek([fakeProduct(1, [['Azul Marinho', 5]])], 'M', 5);
        expect(week.days.map((day) => Boolean(day.option))).toEqual([true, false, true, false, true]);
        expect(week).toMatchObject({ filled: 3, unitsInStock: 5 });
    });

    it('five different pieces win over repeated units when there is variety', () => {
        const stocked = [EGYPTIAN, MODAL, POLO].map((id) => fakeProduct(id, [['Preto', 5], ['Azul Marinho', 5], ['Branco', 5]]));
        const { days, repeatsColor } = buildWeek(stocked, 'M', 5);
        expect(new Set(days.map((day) => day.option.variant.id)).size).toBe(5);
        expect(days.map((day) => day.option.product.id)).toEqual([MODAL, EGYPTIAN, POLO, EGYPTIAN, MODAL]);
        expect(repeatsColor).toBe(false);
    });

    it('spreads a scarce color instead of leaving a long run of the other', () => {
        const stocked = [1, 2, 3, 4, 5].map((id) => fakeProduct(id, id === 5 ? [['Preto', 1]] : [['Azul Marinho', 1]]));
        const { days } = buildWeek(stocked, 'M', 5);
        expect(days.findIndex((day) => day.option.variant.color === 'Preto')).toBe(2);
    });

    it('stays quick with a much larger catalog', () => {
        const stocked = Array.from({ length: 20 }, (_, index) => fakeProduct(index + 1, [['Preto', 3]]));
        const started = performance.now();
        expect(buildWeek(stocked, 'M', 5).filled).toBe(5);
        expect(performance.now() - started).toBeLessThan(1000);
    });
});

describe('swapping a day', () => {
    it('refuses a swap that would exceed stock', () => {
        const { days } = buildWeek(products, 'M', 5);
        const options = optionsForSize(products, 'M');
        // Navy polo M has a single unit: putting it on two days must fail.
        // The plan already uses it on Friday, so Monday cannot take it.
        const polo = options.find((option) => option.product.id === POLO && option.variant.color === 'Azul Marinho');
        expect(days[4].option.variant.id).toBe(polo.variant.id);
        expect(swapDay(days, 0, polo)).toBe(days);
        expect(choicesForDay(days, 0, options)).not.toContain(polo);
        // Friday gives it up: now Monday can.
        const egyptian = options.find((option) => option.product.id === EGYPTIAN);
        const freed = swapDay(days, 4, egyptian);
        expect(swapDay(freed, 0, polo)[0].option).toBe(polo);
    });
});

describe('a single piece', () => {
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
        expect(weekToLines(days)).toEqual([{ productId: POLO, variantId: days[0].option.variant.id, quantity: 1, stock: 1 }]);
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
