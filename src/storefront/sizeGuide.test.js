import { describe, expect, it } from 'vitest';
import { recommendSize, validateMeasurements } from './sizeGuide';

const sizes = ['P', 'M', 'G', 'GG', 'XG'];

describe('recommendSize', () => {
    it('picks by weight inside a single band', () => {
        expect(recommendSize({ height: 170, weight: 60, sizes }).size).toBe('P');
        expect(recommendSize({ height: 176, weight: 72, sizes }).size).toBe('M');
        expect(recommendSize({ height: 180, weight: 82, sizes }).size).toBe('G');
    });

    it('uses fit preference to break overlaps', () => {
        expect(recommendSize({ height: 178, weight: 77, fit: 'justo', sizes }).size).toBe('M');
        expect(recommendSize({ height: 178, weight: 77, fit: 'folgado', sizes }).size).toBe('G');
    });

    it('goes one size up for height beyond the band', () => {
        const result = recommendSize({ height: 188, weight: 72, sizes });
        expect(result.size).toBe('G');
        expect(result.reason).toMatch(/altura/);
    });

    it('only ever names a size the product is sold in', () => {
        expect(recommendSize({ height: 190, weight: 104, sizes: ['P', 'M', 'G', 'GG'] })).toBeNull();
        expect(recommendSize({ height: 190, weight: 104, sizes }).size).toBe('XG');
    });

    it('returns null for invalid measurements', () => {
        expect(recommendSize({ height: 'abc', weight: 80, sizes })).toBeNull();
        expect(recommendSize({ height: 120, weight: 80, sizes })).toBeNull();
    });

    it('offers an alternative inside an overlap', () => {
        const result = recommendSize({ height: 176, weight: 77, fit: 'justo', sizes });
        expect(result).toMatchObject({ size: 'M', alternative: 'G' });
    });
});

describe('validateMeasurements', () => {
    it('explains what is expected', () => {
        expect(validateMeasurements({ height: '', weight: '' })).toEqual({
            height: expect.stringMatching(/centímetros/),
            weight: expect.stringMatching(/quilos/),
        });
        expect(validateMeasurements({ height: 180, weight: 80 })).toEqual({});
    });
});
