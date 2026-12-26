import { describe, expect, it } from 'vitest';
import { bagDiscount, discountStatus, discountedPrice, nextTier, tierFor, withDiscount } from './discount';

const TSHIRT = 169.9;
const POLO = 249.99;
const percent = (count) => tierFor(count)?.percent ?? 0;

describe('tiers of the progressive discount', () => {
    it('gives nothing up to 2 pieces, 16% for 3 and 4, 20% from 5 on', () => {
        expect([0, 1, 2, 3, 4, 5, 6, 12].map(percent)).toEqual([0, 0, 0, 16, 16, 20, 20, 20]);
    });

    it('says how many pieces are missing for the next tier', () => {
        expect([0, 1, 2, 3, 4].map((count) => nextTier(count).missing)).toEqual([3, 2, 1, 2, 1]);
        expect(nextTier(2).tier.percent).toBe(16);
        expect(nextTier(3).tier.percent).toBe(20);
        expect(nextTier(5)).toBeNull();
    });

    it('puts it in words, in the singular and in the plural', () => {
        expect(discountStatus(1)).toEqual({ now: '1 peça: ainda sem desconto.', next: 'Faltam 2 peças para 16% OFF.' });
        expect(discountStatus(2).next).toBe('Falta 1 peça para 16% OFF.');
        expect(discountStatus(3)).toEqual({ now: '3 peças: 16% OFF em todas.', next: 'Faltam 2 peças para 20% OFF.' });
        expect(discountStatus(5)).toEqual({ now: '5 peças: 20% OFF em todas.', next: '' });
    });
});

describe('price per piece', () => {
    it.each([
        ['camiseta', TSHIRT, 142.72, 135.92],
        ['polo', POLO, 209.99, 199.99],
    ])('%s', (_name, price, atThree, atFive) => {
        expect(discountedPrice(price, tierFor(2))).toBe(price);
        expect(discountedPrice(price, tierFor(3))).toBe(atThree);
        expect(discountedPrice(price, tierFor(5))).toBe(atFive);
    });

    it('invents no price when there is none', () => {
        expect(discountedPrice(null, tierFor(3))).toBeNull();
        expect(withDiscount(null, 3)).toMatchObject({ subtotal: null, discount: 0, total: null });
    });
});

describe('total of several pieces', () => {
    // [camisetas, polos, subtotal, discount, total]
    it.each([
        [2, 0, 339.8, 0, 339.8],
        [1, 1, 419.89, 0, 419.89],
        [3, 0, 509.7, 81.55, 428.15],
        [2, 1, 589.79, 94.37, 495.42],
        [2, 2, 839.78, 134.36, 705.42],
        [5, 0, 849.5, 169.9, 679.6],
        [3, 2, 1009.68, 201.94, 807.74],
    ])('%i camisetas and %i polos', (tshirts, polos, subtotal, discount, total) => {
        const sum = tshirts * TSHIRT + polos * POLO;
        expect(withDiscount(sum, tshirts + polos)).toMatchObject({ subtotal, discount, total });
    });
});

describe('the bag', () => {
    const bag = (discount) => ({ subtotal: 509.7, totalQuantity: 3, discount });

    it('works the discount out while the API answers none', () => {
        expect(bagDiscount(bag(0))).toMatchObject({ discount: 81.55, total: 428.15, tier: { percent: 16 } });
        expect(bagDiscount(bag(null))).toMatchObject({ discount: 81.55 });
    });

    it('takes the API figure when there is one, never both', () => {
        expect(bagDiscount(bag(81.54))).toMatchObject({ discount: 81.54, total: 428.16, tier: { percent: 16 } });
    });

    it('claims no percentage for a discount that is not the tier', () => {
        expect(bagDiscount(bag(50))).toEqual({ tier: null, subtotal: 509.7, discount: 50, total: 459.7 });
    });
});
