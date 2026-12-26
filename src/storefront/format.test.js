import { describe, expect, it } from 'vitest';
import { costPerUse, formatDeliveryWindow, formatPrice, formatPriceRange, formatZip, joinList } from './format';

describe('delivery window', () => {
    it('says one date when both ends are the same day', () => {
        // The API's own text reads "Chega entre 26/12 e 26/12".
        const option = { minDate: '2026-12-26', maxDate: '2026-12-26', dateLabel: 'Chega entre 26/12 e 26/12' };
        expect(formatDeliveryWindow(option)).toBe('Chega em 26/12');
        expect(formatDeliveryWindow({ ...option, maxDate: '2027-01-02' })).toBe('Chega entre 26/12 e 02/01');
    });

    it('falls back to the text or the working days the API gives, and to nothing without them', () => {
        expect(formatDeliveryWindow({ dateLabel: 'Chega em breve' })).toBe('Chega em breve');
        expect(formatDeliveryWindow({ minDays: 1, maxDays: 1 })).toBe('1 dia útil');
        expect(formatDeliveryWindow({ minDays: 2, maxDays: 5 })).toBe('2 a 5 dias úteis');
        expect(formatDeliveryWindow({})).toBe('');
    });
});

describe('text helpers', () => {
    it('never renders a price that does not exist', () => {
        expect(formatPrice(null)).toBe('');
        expect(formatPriceRange(null, null)).toBe('');
        expect(formatPriceRange(139.9, 249.99)).toMatch(/^A partir de R\$\s139,90$/);
    });

    it('joins sizes as people say them', () => {
        expect(joinList([])).toBe('');
        expect(joinList(['M'])).toBe('M');
        expect(joinList(['P', 'M', 'G'])).toBe('P, M e G');
    });

    it('formats the zip code while typing', () => {
        expect(formatZip('01310')).toBe('01310');
        expect(formatZip('01310100')).toBe('01310-100');
    });

    it('rounds the cost per use up, never down', () => {
        expect(costPerUse(139.9)).toMatchObject({ value: 2.7, uses: 52 });
        expect(costPerUse(null)).toBeNull();
    });
});
