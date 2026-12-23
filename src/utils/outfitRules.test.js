import { describe, it, expect } from 'vitest';
import {
    colorCoordinationScore,
    colorFamily,
    COLOR_WEIGHTS,
    primaryColorFamily,
    styleScore,
    STYLE_WEIGHTS,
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

    it('keeps navy apart from blue for a free-text color dislike', () => {
        expect(allows(['azul'], { colors: ['Azul marinho'] })).toBe(true);
        expect(allows(['azul'], { colors: ['Azul claro'] })).toBe(false);
        expect(allows(['Azul marinho'], { colors: ['Azul'] })).toBe(true);
    });
});

describe('profileScore (likes)', () => {
    it('boosts favorite colors, matched by name prefix and accents', () => {
        const profile = { favoriteColors: ['Azul'] };
        expect(profileScore({ colors: ['azul claro'] }, profile)).toBe(PROFILE_WEIGHTS.favoriteColor);
        expect(profileScore({ colors: ['Preto'] }, profile)).toBe(0);
    });

    it('treats "Azul" and "Azul marinho" (separate onboarding options) as different colors', () => {
        expect(profileScore({ colors: ['Azul marinho'] }, { favoriteColors: ['Azul'] })).toBe(0);
        expect(profileScore({ colors: ['Azul'] }, { favoriteColors: ['Azul marinho'] })).toBe(0);
        expect(profileScore({ colors: ['azul marinho'] }, { favoriteColors: ['Azul marinho'] }))
            .toBe(PROFILE_WEIGHTS.favoriteColor);
        expect(profileScore({ colors: ['Rosa claro'] }, { favoriteColors: ['Rosa'] }))
            .toBe(PROFILE_WEIGHTS.favoriteColor);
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

    it('does not score "dia a dia", the calendar default for days without events', () => {
        expect(occasionScore({ type: 'tshirt' }, 'dia a dia')).toBe(0);
        expect(occasionScore({ type: 'sneakers', occasions: ['dia a dia'] }, 'Dia a dia')).toBe(0);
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

describe('styleScore', () => {
    it('scores exact matches above whole-word prefixes, ignoring case/accents', () => {
        expect(styleScore({ styles: ['Clássico'] }, ['classico'])).toBe(STYLE_WEIGHTS.exact);
        expect(styleScore({ styles: ['Casual executivo'] }, ['casual'])).toBe(STYLE_WEIGHTS.partial);
        expect(styleScore({ styles: ['Smart casual'] }, ['casual'])).toBe(0);
        expect(styleScore({ styles: ['Casual'] }, ['smart casual'])).toBe(0);
        expect(styleScore({ styles: ['Formal'] }, [])).toBe(0);
        expect(styleScore({}, ['formal'])).toBe(0);
    });
});

describe('color coordination', () => {
    it('uses the primary color family, with jeans as neutral', () => {
        expect(primaryColorFamily({ colors: ['Verde', 'Branco'] })).toBe('green');
        expect(primaryColorFamily({ type: 'jeans', colors: ['Azul'] })).toBe('neutral');
        expect(primaryColorFamily({})).toBeNull();
    });

    it('neutrals and unknown colors go with everything; same family is fine', () => {
        const red = { colors: ['Vermelho'] };
        expect(colorCoordinationScore({ colors: ['Preto'] }, [red])).toBe(0);
        expect(colorCoordinationScore({ colors: ['xadrez'] }, [red])).toBe(0);
        expect(colorCoordinationScore({ colors: ['Vinho'] }, [red])).toBe(0);
        expect(colorCoordinationScore({ colors: ['Verde'] }, [])).toBe(0);
    });

    it('penalizes each clashing saturated piece', () => {
        const picked = [{ colors: ['Vermelho'] }, { colors: ['Laranja'] }];
        expect(colorCoordinationScore({ colors: ['Verde'] }, picked)).toBe(2 * COLOR_WEIGHTS.clash);
        expect(colorCoordinationScore({ colors: ['Rosa'] }, [{ colors: ['Preto'] }])).toBe(0);
    });
});
