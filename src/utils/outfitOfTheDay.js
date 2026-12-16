/**
 * Deterministic "outfit of the day": picks one item per core category from the
 * wardrobe, stable for a given day (so it doesn't shuffle on every render) but
 * changing daily. No AI cost — a lightweight daily hook to bring users back.
 */

import { garmentsConflict, getOccupiedCategories, resolveGarmentType } from './garmentTaxonomy';
import {
    filterWithFallback,
    occasionAllows,
    occasionScore,
    occasionWorkContext,
    profileAllows,
    profileScore,
    temperatureAllows,
    temperatureBand,
    temperatureScore,
} from './outfitRules';

function hashString(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) {
        h = (h << 5) - h + str.charCodeAt(i);
        h |= 0; // 32-bit
    }
    return Math.abs(h);
}

// Uses the user's local calendar date (not UTC), so the seed and the
// weekday/weekend context roll over at the user's own midnight.
export function todayKey(date = new Date()) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`; // YYYY-MM-DD
}

/**
 * Whether a day seed (YYYY-MM-DD) falls on a weekday (Mon-Fri). The date is
 * read as a calendar date, so the result doesn't depend on the runtime timezone.
 * Returns false for seeds that aren't a date.
 */
export function isWeekdaySeed(seed) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(seed));
    if (!match) return false;
    const day = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))).getUTCDay();
    return day >= 1 && day <= 5;
}

// Garment types that don't belong in a work look. Only casual types that
// clearly exist in the taxonomy are listed; everything else stays eligible.
export const NON_WORK_TYPES = Object.freeze(new Set([
    'shorts',
    'joggers',
    'leggings',
    'tank_top',
]));

export function isWorkAppropriate(item) {
    return !NON_WORK_TYPES.has(resolveGarmentType(item));
}

/**
 * Applies the work filter to a slot's candidates. When the filter would leave
 * the slot empty (e.g. the wardrobe only has shorts), falls back to the
 * unfiltered candidates so the card still shows a complete look.
 */
export function workCandidates(candidates) {
    return filterWithFallback(candidates, isWorkAppropriate);
}

/**
 * @param {Array} items - wardrobe items
 * @param {string} seed - a per-day seed (default: today)
 * @param {{cold?: boolean, tempC?: number, preferStyles?: string[], workContext?: boolean,
 *   occasion?: string, profile?: Object}} [opts]
 *   - tempC: current temperature; sets the band (cold < 18, mild 18-26, hot > 26).
 *     Cold adds an outerwear piece (warm ones preferred) and excludes shorts
 *     (with fallback); hot never adds outerwear and favors light pieces
 *   - cold: legacy flag, used as the cold band when tempC isn't known
 *   - workContext: exclude non-work pieces (shorts, joggers, leggings, tank
 *     tops). Defaults to true on weekdays (Mon-Fri) of the seed date, false on
 *     weekends; falls back to all pieces when none would be left
 *   - occasion: the calendar occasion (api/_occasions.js). "trabalho" and
 *     "casual executivo" turn the work filter on even on weekends; "esporte",
 *     "lazer" and "viagem" turn it off even on weekdays. Dressy occasions
 *     (festa, evento formal, casamento ou formatura) exclude casual types,
 *     with fallback. Types that suit the occasion get a score boost
 *   - profile: the onboarding profile. Its dislikes are a hard filter (with
 *     the same per-slot fallback); favorite colors and archetypes raise an
 *     item's score among the eligible ones (see profileScore)
 *   - preferStyles: bias each category toward items whose styles match (e.g. a
 *     formal day prefers "Formal"/"Smart casual"); falls back to all when none match
 * @returns {Array} one item per available core category (+ outerwear when cold)
 */
export function pickOutfitOfTheDay(items = [], seed = todayKey(), opts = {}) {
    const workContext = opts.workContext ?? occasionWorkContext(opts.occasion) ?? isWeekdaySeed(seed);
    const allowedByOccasion = occasionAllows(opts.occasion);
    const band = temperatureBand(opts.tempC, opts.cold);
    const allowedByTemperature = temperatureAllows(band);
    const allowedByProfile = profileAllows(opts.profile);
    const prefer = (opts.preferStyles || []).map((s) => s.toLowerCase());
    const matchesPreferred = (item) => {
        if (prefer.length === 0) return false;
        const styles = (item.styles || []).map((s) => String(s).toLowerCase());
        return styles.some((s) => prefer.some((p) => s.includes(p) || p.includes(s)));
    };

    const pickFrom = (candidates, slot) => {
        if (candidates.length === 0) return null;
        const preferred = candidates.filter(matchesPreferred);
        const pool = preferred.length > 0 ? preferred : candidates;
        // Occasion fit, temperature fit and profile likes rank the pool; the day seed rotates among the best.
        const scores = pool.map((item) => occasionScore(item, opts.occasion)
            + temperatureScore(item, band)
            + profileScore(item, opts.profile));
        const best = Math.max(...scores);
        const top = pool.filter((_, i) => scores[i] === best);
        return top[hashString(`${seed}:${slot}`) % top.length];
    };

    const outfit = [];
    const addForSlot = (slot, acceptedCategories = [slot]) => {
        if (outfit.some((item) => getOccupiedCategories(item).includes(slot))) return;

        const available = items.filter((item) =>
            acceptedCategories.includes(item.category)
            && !outfit.some((selected) => garmentsConflict(selected, item)));
        // Hard filters, each falling back to its input when it would empty the slot.
        const forWork = workContext ? workCandidates(available) : available;
        const forOccasion = filterWithFallback(forWork, allowedByOccasion);
        const forTemperature = filterWithFallback(forOccasion, allowedByTemperature);
        const candidates = filterWithFallback(forTemperature, allowedByProfile);
        const selected = pickFrom(candidates, slot);
        if (selected) outfit.push(selected);
    };

    // A set competes with a separate bottom as the structural base of the look.
    // Its occupied slots determine which individual pieces can still be added.
    addForSlot('bottoms', ['bottoms', 'sets']);
    addForSlot('tops');
    addForSlot('shoes');
    if (band === 'cold') addForSlot('outerwear');

    return outfit;
}
