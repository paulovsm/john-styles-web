import { describe, it, expect } from 'vitest';
import {
    colorFamily,
    filterWithFallback,
    isBrightColor,
    occasionAllows,
    occasionScore,
    occasionWorkContext,
    OCCASION_WEIGHTS,
    profileAllows,
    profileScore,
    PROFILE_WEIGHTS,
    temperatureAllows,
    temperatureBand,
    temperatureScore,
    TEMPERATURE_WEIGHTS,
} from './outfitRules';

describe('filterWithFallback', () => {
    it('filters, or returns the input when nothing would be left', () => {
        expect(filterWithFallback([1, 2, 3], (n) => n > 1)).toEqual([2, 3]);
        expect(filterWithFallback([1, 2], (n) => n > 5)).toEqual([1, 2]);
    });
});

describe('colors', () => {
    it('maps names to families ignoring case and accents', () => {
        expect(colorFamily('Preto')).toBe('neutral');
        expect(colorFamily('Azul marinho')).toBe('neutral');
        expect(colorFamily('AZUL claro')).toBe('blue');
        expect(colorFamily('Lilás')).toBe('purple');
        expect(colorFamily('xadrez')).toBeNull();
    });

    it('treats saturated hues as bright but not muted shades', () => {
        expect(isBrightColor('Vermelho')).toBe(true);
        expect(isBrightColor('Amarelo')).toBe(true);
        expect(isBrightColor('Vinho')).toBe(false);
        expect(isBrightColor('Verde militar')).toBe(false);
        expect(isBrightColor('Rosa claro')).toBe(false);
        expect(isBrightColor('Azul')).toBe(false);
    });
});

describe('profileAllows (dislikes)', () => {
    const allows = (dislikes, item) => profileAllows({ dislikes })(item);

    it('allows everything without dislikes', () => {
        expect(allows(undefined, { type: 'shorts' })).toBe(true);
        expect(allows([], { type: 'shorts' })).toBe(true);
    });

    it('reads the canonical onboarding tokens', () => {
        expect(allows(['cores vivas'], { colors: ['Vermelho'] })).toBe(false);
        expect(allows(['cores vivas'], { colors: ['Preto'] })).toBe(true);
        expect(allows(['roupas justas'], { type: 'leggings' })).toBe(false);
        expect(allows(['roupas justas'], { name: 'Calça skinny', type: 'jeans' })).toBe(false);
        expect(allows(['estampas grandes'], { name: 'Camiseta Preta Estampada' })).toBe(false);
        expect(allows(['logos grandes'], { name: 'Moletom logo' })).toBe(false);
        expect(allows(['roupas muito formais'], { type: 'suit', category: 'sets' })).toBe(false);
        expect(allows(['roupas muito formais'], { type: 'shirt', styles: ['Smart casual'] })).toBe(true);
    });

    it('normalizes case/diacritics and reads free text as type, color or style', () => {
        expect(allows(['CORES VIVAS'], { colors: ['amarelo'] })).toBe(false);
        expect(allows(['Regata'], { type: 'tank_top' })).toBe(false);
        expect(allows(['bermuda'], { name: 'Bermuda de sarja', category: 'bottoms' })).toBe(false);
        expect(allows(['Laranja'], { colors: ['laranja'] })).toBe(false);
        expect(allows(['streetwear'], { styles: ['Streetwear'] })).toBe(false);
        expect(allows(['streetwear'], { styles: ['Casual'] })).toBe(true);
        // A sentence is not read as a garment type.
        expect(allows(['não gosto de calça muito larga'], { type: 'casual_pants' })).toBe(true);
    });
});

describe('profileScore (likes)', () => {
    it('boosts favorite colors, matched by name prefix and accents', () => {
        const profile = { favoriteColors: ['Azul'] };
        expect(profileScore({ colors: ['azul claro'] }, profile)).toBe(PROFILE_WEIGHTS.favoriteColor);
        expect(profileScore({ colors: ['Preto'] }, profile)).toBe(0);
    });

    it('boosts items that express an archetype', () => {
        const profile = { styleArchetypes: ['classic'] };
        expect(profileScore({ type: 'dress_shoes' }, profile)).toBe(PROFILE_WEIGHTS.archetype);
        expect(profileScore({ type: 'tshirt', styles: ['Social'] }, profile)).toBe(PROFILE_WEIGHTS.archetype);
        expect(profileScore({ type: 'tshirt' }, profile)).toBe(0);
        expect(profileScore({ colors: ['Branco', 'Cinza'] }, { styleArchetypes: ['minimalist'] })).toBe(PROFILE_WEIGHTS.archetype);
    });

    it('is zero without a profile', () => {
        expect(profileScore({ colors: ['Azul'] }, undefined)).toBe(0);
    });
});

describe('occasion rules', () => {
    it('turns the work filter on, off, or leaves the weekday default', () => {
        expect(occasionWorkContext('trabalho')).toBe(true);
        expect(occasionWorkContext('Casual Executivo')).toBe(true);
        expect(occasionWorkContext('esporte')).toBe(false);
        expect(occasionWorkContext('lazer')).toBe(false);
        expect(occasionWorkContext('viagem')).toBe(false);
        expect(occasionWorkContext('dia a dia')).toBeNull();
        expect(occasionWorkContext(undefined)).toBeNull();
    });

    it('excludes casual types on dressy occasions only', () => {
        expect(occasionAllows('festa')({ type: 'sneakers' })).toBe(false);
        expect(occasionAllows('festa')({ type: 'tshirt' })).toBe(true);
        expect(occasionAllows('evento formal')({ type: 'tshirt' })).toBe(false);
        expect(occasionAllows('casamento ou formatura')({ type: 'shorts' })).toBe(false);
        expect(occasionAllows('casamento ou formatura')({ type: 'dress_shoes' })).toBe(true);
        expect(occasionAllows('esporte')({ type: 'shorts' })).toBe(true);
        expect(occasionAllows(undefined)({ type: 'shorts' })).toBe(true);
    });

    it('boosts types that suit the occasion and items tagged with it', () => {
        expect(occasionScore({ type: 'joggers' }, 'esporte')).toBe(OCCASION_WEIGHTS.type);
        expect(occasionScore({ type: 'joggers' }, 'trabalho')).toBe(0);
        expect(occasionScore({ type: 'shirt', occasions: ['trabalho'] }, 'trabalho'))
            .toBe(OCCASION_WEIGHTS.type + OCCASION_WEIGHTS.tagged);
        expect(occasionScore({ type: 'shirt' }, undefined)).toBe(0);
    });
});

describe('temperature rules', () => {
    it('derives bands from tempC, falling back to the legacy cold flag', () => {
        expect(temperatureBand(10)).toBe('cold');
        expect(temperatureBand(17)).toBe('cold');
        expect(temperatureBand(18)).toBe('mild');
        expect(temperatureBand(26)).toBe('mild');
        expect(temperatureBand(27)).toBe('hot');
        expect(temperatureBand(30, true)).toBe('hot'); // tempC wins
        expect(temperatureBand(undefined, true)).toBe('cold');
        expect(temperatureBand(undefined, false)).toBeNull();
        expect(temperatureBand(Number.NaN)).toBeNull();
    });

    it('excludes shorts only when cold', () => {
        expect(temperatureAllows('cold')({ type: 'shorts' })).toBe(false);
        expect(temperatureAllows('cold')({ type: 'sandals' })).toBe(true);
        expect(temperatureAllows('hot')({ type: 'shorts' })).toBe(true);
        expect(temperatureAllows(null)({ type: 'shorts' })).toBe(true);
    });

    it('scores warmth for the band', () => {
        expect(temperatureScore({ type: 'coat' }, 'cold')).toBe(TEMPERATURE_WEIGHTS.warmOuterwear);
        expect(temperatureScore({ type: 'blazer' }, 'cold')).toBe(0);
        expect(temperatureScore({ type: 'sandals' }, 'cold')).toBe(TEMPERATURE_WEIGHTS.sandals);
        expect(temperatureScore({ type: 'tshirt' }, 'hot')).toBe(TEMPERATURE_WEIGHTS.lightTop);
        expect(temperatureScore({ type: 'boots' }, 'hot')).toBe(-TEMPERATURE_WEIGHTS.boots);
        expect(temperatureScore({ type: 'suit' }, 'hot')).toBe(TEMPERATURE_WEIGHTS.heavySet);
        expect(temperatureScore({ type: 'coat' }, 'mild')).toBe(0);
    });
});
