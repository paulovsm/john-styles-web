/**
 * Rules the outfit-of-the-day picker applies on top of its daily seed. Each
 * rule is either a hard filter (a predicate the picker applies with an explicit
 * fallback, see filterWithFallback) or a score contribution. Kept free of React
 * and storage so every rule is unit-testable on plain item objects.
 */

import { normalizeGarmentType, normalizeText, resolveGarmentType } from './garmentTaxonomy';

const norm = (value) => (typeof value === 'string' ? normalizeText(value) : '');
const list = (value) => (Array.isArray(value) ? value : value ? [value] : []);

/**
 * Applies a hard filter to a slot's candidates. When the filter would leave the
 * slot empty, returns the unfiltered candidates instead so the look stays
 * complete. Every hard filter in the picker goes through here.
 */
export function filterWithFallback(candidates, predicate) {
    const filtered = candidates.filter(predicate);
    return filtered.length > 0 ? filtered : candidates;
}

export function itemType(item) {
    return resolveGarmentType(item);
}

export function itemColors(item) {
    return list(item?.colors).map(norm).filter(Boolean);
}

export function itemStyles(item) {
    return list(item?.styles).map(norm).filter(Boolean);
}

// --- Colors --------------------------------------------------------------

// Color family per normalized color name (PT / EN / ES). Neutrals combine with
// everything; navy is treated as a neutral, as it is in classic menswear.
const COLOR_FAMILIES = {
    neutral: ['preto', 'black', 'negro', 'branco', 'white', 'blanco', 'cinza', 'cinzento', 'gray', 'grey', 'gris',
        'bege', 'beige', 'marrom', 'castanho', 'brown', 'marron', 'cafe', 'caqui', 'khaki', 'areia', 'nude',
        'off white', 'creme', 'cream', 'azul marinho', 'marinho', 'navy', 'grafite', 'chumbo'],
    blue: ['azul', 'blue', 'celeste', 'azul claro', 'jeans', 'denim'],
    red: ['vermelho', 'red', 'rojo', 'vinho', 'bordo', 'bordeaux', 'burgundy'],
    green: ['verde', 'green', 'oliva', 'olive', 'verde militar', 'militar'],
    yellow: ['amarelo', 'yellow', 'amarillo', 'mostarda', 'mustard', 'dourado', 'gold', 'dorado'],
    orange: ['laranja', 'orange', 'naranja', 'terracota'],
    pink: ['rosa', 'pink', 'rosa claro', 'fucsia', 'fuchsia', 'pink claro'],
    purple: ['roxo', 'purple', 'morado', 'lilas', 'lilac', 'violeta', 'violet'],
};
const FAMILY_BY_COLOR = Object.fromEntries(
    Object.entries(COLOR_FAMILIES).flatMap(([family, names]) => names.map((name) => [name, family])),
);

/** Family of one color name, trying the full name then its first word; null if unknown. */
export function colorFamily(color) {
    const key = norm(color);
    if (!key) return null;
    return FAMILY_BY_COLOR[key] || FAMILY_BY_COLOR[key.split(' ')[0]] || null;
}

// Saturated colors for the "cores vivas" dislike. Darker/muted shades of the
// same hue (vinho, oliva, mostarda, ...) and "claro/escuro/pastel" variants
// are not considered bright.
const BRIGHT_COLORS = new Set(['vermelho', 'red', 'rojo', 'amarelo', 'yellow', 'amarillo', 'laranja', 'orange',
    'naranja', 'rosa', 'pink', 'fucsia', 'fuchsia', 'roxo', 'purple', 'morado', 'verde', 'green', 'turquesa',
    'turquoise', 'neon', 'lilas']);
const MUTED_MODIFIERS = ['claro', 'escuro', 'pastel', 'light', 'dark', 'militar', 'oliva'];

export function isBrightColor(color) {
    const key = norm(color);
    if (!key) return false;
    const words = key.split(' ');
    if (words.some((word) => MUTED_MODIFIERS.includes(word))) return false;
    return BRIGHT_COLORS.has(key) || BRIGHT_COLORS.has(words[0]);
}

/**
 * Two color names match when they are equal, or share their first word and
 * their color family ("azul" ~ "azul claro"). The family check keeps distinct
 * colors that start with the same word apart: "azul marinho" (navy, a
 * neutral) is its own option in the onboarding and doesn't match "azul".
 */
export function sameColorName(a, b) {
    const x = norm(a);
    const y = norm(b);
    if (!x || !y) return false;
    if (x === y) return true;
    return x.split(' ')[0] === y.split(' ')[0] && colorFamily(x) === colorFamily(y);
}

// --- Profile (onboarding) --------------------------------------------------

const nameHas = (item, words) => {
    const text = ` ${norm(item?.name)} ${itemStyles(item).join(' ')} `;
    return words.some((word) => text.includes(word));
};

// The onboarding stores these canonical (PT) dislike tokens; see DISLIKES in
// src/pages/OnboardingPage.jsx. Pattern/logo/fit aren't fields on an item, so
// those rules read the item's name and styles.
const KNOWN_DISLIKES = {
    'cores vivas': (item) => itemColors(item).some(isBrightColor),
    'roupas justas': (item) => ['leggings', 'bodysuit'].includes(itemType(item))
        || nameHas(item, [' skinny', ' justa', ' justo', ' slim fit']),
    'estampas grandes': (item) => nameHas(item, [' estampad', ' estampa ', ' print', ' floral']),
    'logos grandes': (item) => nameHas(item, [' logo']),
    'roupas muito formais': (item) => ['suit', 'tuxedo'].includes(itemType(item))
        || itemStyles(item).includes('formal'),
};

/**
 * Builds a predicate for one dislike. Canonical tokens use the rules above.
 * Free text (e.g. from the AI profile import) is matched as a garment type
 * ("regata", "bermuda"), a category, a color or an exact style. Only short
 * phrases (up to 2 words) are read as a type, so a sentence that merely
 * mentions "calça" doesn't exclude every pair of pants.
 */
function dislikePredicate(raw) {
    const token = norm(raw);
    if (!token) return null;
    if (KNOWN_DISLIKES[token]) return KNOWN_DISLIKES[token];

    const type = token.split(' ').length <= 2 ? normalizeGarmentType(token) : null;
    if (type) return (item) => itemType(item) === type;
    if (colorFamily(token)) return (item) => itemColors(item).some((color) => sameColorName(color, token));
    return (item) => norm(item?.category) === token || itemStyles(item).includes(token);
}

/** True when the item matches none of the profile's dislikes. */
export function profileAllows(profile) {
    const predicates = list(profile?.dislikes).map(dislikePredicate).filter(Boolean);
    if (predicates.length === 0) return () => true;
    return (item) => !predicates.some((disliked) => disliked(item));
}

// Archetype id (onboarding "aesthetic") -> the styles and garment types that
// express it. Ids come from src/utils/archetypes.js.
const ARCHETYPE_SIGNALS = {
    casual: { styles: ['casual'], types: ['tshirt', 'jeans', 'sneakers'] },
    classic: { styles: ['classico', 'classic', 'social', 'formal', 'alfaiataria'], types: ['shirt', 'trousers', 'dress_shoes', 'loafers', 'blazer'] },
    streetwear: { styles: ['streetwear', 'street', 'urbano'], types: ['hoodie', 'sweatshirt', 'sneakers', 'cargo_pants'] },
    minimalist: { styles: ['minimalista', 'minimalist', 'basico', 'basic'], types: [] },
    sporty: { styles: ['esportivo', 'sporty', 'sport', 'athleisure'], types: ['sneakers', 'joggers', 'tshirt'] },
    elegant: { styles: ['elegante', 'elegant', 'sofisticado'], types: ['blazer', 'shirt', 'loafers', 'dress_shoes', 'heels', 'dress', 'trousers'] },
};

export const PROFILE_WEIGHTS = Object.freeze({
    favoriteColor: 2, // the item has one of the user's favorite colors
    archetype: 1, // the item's type/style expresses one of the user's archetypes
});

/**
 * Positive score from the profile's likes. Never negative and never a filter:
 * an item without a liked color/archetype stays eligible.
 */
export function profileScore(item, profile) {
    if (!profile) return 0;
    let score = 0;

    const favorites = list(profile.favoriteColors);
    if (favorites.length > 0 && itemColors(item).some((color) => favorites.some((fav) => sameColorName(color, fav)))) {
        score += PROFILE_WEIGHTS.favoriteColor;
    }

    const type = itemType(item);
    const styles = itemStyles(item);
    const archetypeMatch = list(profile.styleArchetypes).some((id) => {
        const signals = ARCHETYPE_SIGNALS[id];
        if (!signals) return false;
        if (id === 'minimalist' && itemColors(item).length > 0 && itemColors(item).every((c) => colorFamily(c) === 'neutral')) return true;
        return signals.types.includes(type) || styles.some((style) => signals.styles.includes(style));
    });
    if (archetypeMatch) score += PROFILE_WEIGHTS.archetype;

    return score;
}

// --- Calendar occasion -------------------------------------------------------

// Occasions are the canonical PT tokens classified server-side in
// api/_occasions.js. Work occasions turn the weekday work filter on even on a
// weekend; relaxed ones turn it off even on a weekday.
const WORK_OCCASIONS = new Set(['trabalho', 'casual executivo']);
const RELAXED_OCCASIONS = new Set(['esporte', 'lazer', 'viagem']);

// Dressy occasions exclude clearly casual types (hard filter, with fallback).
const DRESSY_EXCLUDED = ['shorts', 'joggers', 'leggings', 'tank_top', 'sneakers'];
const OCCASION_EXCLUDED_TYPES = {
    festa: DRESSY_EXCLUDED,
    'evento formal': [...DRESSY_EXCLUDED, 'tshirt', 'hoodie', 'sweatshirt', 'cargo_pants'],
    'casamento ou formatura': [...DRESSY_EXCLUDED, 'tshirt', 'hoodie', 'sweatshirt', 'cargo_pants'],
};

// Types that fit each occasion best (score boost, never a filter).
const FORMAL_EVENT_TYPES = ['suit', 'tuxedo', 'dress', 'shirt', 'trousers', 'dress_shoes', 'heels', 'blazer'];
const OCCASION_BOOSTED_TYPES = {
    trabalho: ['shirt', 'polo', 'blouse', 'trousers', 'chinos', 'skirt', 'loafers', 'dress_shoes', 'blazer'],
    'casual executivo': ['shirt', 'polo', 'chinos', 'trousers', 'loafers', 'blazer'],
    festa: ['shirt', 'blouse', 'dress', 'jumpsuit', 'heels', 'loafers', 'boots'],
    esporte: ['tshirt', 'tank_top', 'shorts', 'joggers', 'leggings', 'sneakers', 'hoodie'],
    encontro: ['shirt', 'blouse', 'dress', 'jeans', 'loafers', 'boots', 'heels'],
    'evento formal': FORMAL_EVENT_TYPES,
    'casamento ou formatura': FORMAL_EVENT_TYPES,
    viagem: ['tshirt', 'jeans', 'chinos', 'casual_pants', 'sneakers', 'jacket'],
    lazer: ['tshirt', 'polo', 'shorts', 'jeans', 'sneakers', 'sandals'],
};

export const OCCASION_WEIGHTS = Object.freeze({
    type: 2, // the garment type suits the day's occasion
    tagged: 2, // the item itself is tagged with the occasion (item.occasions)
});

export function normalizeOccasion(occasion) {
    return norm(occasion) || null;
}

/**
 * Whether the occasion turns the work filter on (true), off (false) or leaves
 * the weekday default (null).
 */
export function occasionWorkContext(occasion) {
    const key = normalizeOccasion(occasion);
    if (WORK_OCCASIONS.has(key)) return true;
    if (RELAXED_OCCASIONS.has(key)) return false;
    return null;
}

export function occasionAllows(occasion) {
    const excluded = OCCASION_EXCLUDED_TYPES[normalizeOccasion(occasion)];
    if (!excluded) return () => true;
    return (item) => !excluded.includes(itemType(item));
}

// "dia a dia" is what api/calendar-today.js answers when the day has no events
// or the classifier fails, so it carries no signal: scoring it would pin every
// uneventful day to the same pieces (t-shirt + jeans + sneakers, or whatever
// is tagged "dia a dia") and stop the daily rotation.
const NEUTRAL_OCCASIONS = new Set(['dia a dia']);

export function occasionScore(item, occasion) {
    const key = normalizeOccasion(occasion);
    if (!key || NEUTRAL_OCCASIONS.has(key)) return 0;
    let score = 0;
    if ((OCCASION_BOOSTED_TYPES[key] || []).includes(itemType(item))) score += OCCASION_WEIGHTS.type;
    if (list(item?.occasions).some((tag) => norm(tag) === key)) score += OCCASION_WEIGHTS.tagged;
    return score;
}

// --- Temperature -------------------------------------------------------------

// Bands from the current temperature (°C): cold < 18, mild 18-26, hot > 26.
export const TEMPERATURE_BANDS = Object.freeze({ coldBelow: 18, hotAbove: 26 });

/**
 * 'cold' | 'mild' | 'hot', or null when unknown (e.g. geolocation denied). A
 * numeric tempC wins; without it the legacy boolean `cold` maps to 'cold'.
 */
export function temperatureBand(tempC, cold = false) {
    if (Number.isFinite(tempC)) {
        if (tempC < TEMPERATURE_BANDS.coldBelow) return 'cold';
        if (tempC > TEMPERATURE_BANDS.hotAbove) return 'hot';
        return 'mild';
    }
    return cold ? 'cold' : null;
}

// Warm outerwear is preferred over blazer/vest when it's cold. Sandals are only
// deprioritized (not excluded): the type also covers dress sandals.
const WARM_OUTERWEAR = ['coat', 'jacket', 'sweater', 'hoodie', 'sweatshirt'];
const LIGHT_TOPS = ['tshirt', 'polo', 'blouse', 'tank_top'];
// Sets that also fill the outerwear slot: too heavy for a hot day.
const HEAVY_SETS = ['suit', 'tuxedo'];

export const TEMPERATURE_WEIGHTS = Object.freeze({
    warmOuterwear: 2, // cold: coat/jacket/sweater/hoodie/sweatshirt over blazer/vest
    boots: 1, // cold: +1, hot: -1
    sandals: -1, // cold
    lightTop: 1, // hot
    heavySet: -2, // hot: suit/tuxedo
});

/** Hard filter for the band: shorts are excluded when it's cold. */
export function temperatureAllows(band) {
    if (band !== 'cold') return () => true;
    return (item) => itemType(item) !== 'shorts';
}

export function temperatureScore(item, band) {
    const type = itemType(item);
    if (band === 'cold') {
        if (WARM_OUTERWEAR.includes(type)) return TEMPERATURE_WEIGHTS.warmOuterwear;
        if (type === 'boots') return TEMPERATURE_WEIGHTS.boots;
        if (type === 'sandals') return TEMPERATURE_WEIGHTS.sandals;
    }
    if (band === 'hot') {
        if (LIGHT_TOPS.includes(type)) return TEMPERATURE_WEIGHTS.lightTop;
        if (type === 'boots') return -TEMPERATURE_WEIGHTS.boots;
        if (HEAVY_SETS.includes(type)) return TEMPERATURE_WEIGHTS.heavySet;
    }
    return 0;
}

// --- Style match (calendar formality -> preferStyles) -------------------------

export const STYLE_WEIGHTS = Object.freeze({
    exact: 4, // an item style equals a preferred style ("Smart casual" = "smart casual")
    partial: 1, // one starts with the other as whole words ("casual" ~ "casual executivo")
});

/**
 * Exact matches beat partial ones. A partial match must be a whole-word
 * PREFIX, so "casual" no longer matches "smart casual" (the old substring
 * check did, letting smart-casual pieces win on a casual day).
 */
export function styleScore(item, preferStyles) {
    const preferred = list(preferStyles).map(norm).filter(Boolean);
    if (preferred.length === 0) return 0;
    let best = 0;
    for (const style of itemStyles(item)) {
        for (const pref of preferred) {
            if (style === pref) return STYLE_WEIGHTS.exact;
            if (style.startsWith(`${pref} `) || pref.startsWith(`${style} `)) best = STYLE_WEIGHTS.partial;
        }
    }
    return best;
}

// --- Color coordination with pieces already in the look -----------------------

export const COLOR_WEIGHTS = Object.freeze({
    clash: -2, // per already-picked piece in a different saturated color family
});

/**
 * Family of an item's primary color (colors[0]). Jeans count as neutral
 * whatever their color; unknown or missing colors return null.
 */
export function primaryColorFamily(item) {
    if (itemType(item) === 'jeans') return 'neutral';
    const [primary] = itemColors(item);
    return primary ? colorFamily(primary) : null;
}

/**
 * Simple rules: neutrals (and unknown colors) go with everything, the same
 * family is fine, two different saturated families clash.
 */
export function colorCoordinationScore(item, picked = []) {
    const family = primaryColorFamily(item);
    if (!family || family === 'neutral') return 0;
    return picked.reduce((score, other) => {
        const otherFamily = primaryColorFamily(other);
        if (!otherFamily || otherFamily === 'neutral' || otherFamily === family) return score;
        return score + COLOR_WEIGHTS.clash;
    }, 0);
}
