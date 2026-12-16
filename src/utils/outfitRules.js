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

/** Two color names match when they are equal or share their first word ("azul" ~ "azul claro"). */
export function sameColorName(a, b) {
    const x = norm(a);
    const y = norm(b);
    return Boolean(x && y) && (x === y || x.split(' ')[0] === y.split(' ')[0]);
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
