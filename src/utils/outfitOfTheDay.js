/**
 * Deterministic "outfit of the day": picks one item per core category from the
 * wardrobe, stable for a given day (so it doesn't shuffle on every render) but
 * changing daily. No AI cost — a lightweight daily hook to bring users back.
 */

import { garmentsConflict, getOccupiedCategories, resolveGarmentType } from './garmentTaxonomy';
import {
    colorCoordinationScore,
    filterWithFallback,
    occasionAllows,
    occasionScore,
    occasionWorkContext,
    profileAllows,
    profileScore,
    styleScore,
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

// Candidates scoring within this margin of the best one share the day's
// rotation; anything further below never wins while a better one exists.
export const NEAR_TOP_MARGIN = 1;

/**
 * Deterministic weighted pick among the near-top candidates. Weight is
 * 1 + 2 x (points above the margin floor), so a best-scored item (weight 3)
 * comes up about three times as often as one a point behind (weight 1), and
 * equal scores rotate evenly. The day seed's hash picks the slot in that
 * weighted list: stable within a day, different across days.
 */
export function pickNearTop(candidates, scores, hash) {
    if (candidates.length === 0) return null;
    const best = Math.max(...scores);
    const floor = best - NEAR_TOP_MARGIN;
    const weighted = candidates
        .map((item, i) => ({ item, weight: scores[i] >= floor ? 1 + 2 * (scores[i] - floor) : 0 }))
        .filter(({ weight }) => weight > 0);
    const total = weighted.reduce((sum, { weight }) => sum + weight, 0);
    let ticket = hash % total;
    for (const { item, weight } of weighted) {
        if (ticket < weight) return item;
        ticket -= weight;
    }
    return weighted[weighted.length - 1].item;
}

/**
 * Score of a candidate for its slot. Weights (see outfitRules.js):
 *   style match with preferStyles  exact +4, whole-word prefix +1
 *   occasion fit                   type suits it +2, item tagged with it +2
 *   temperature fit                cold: warm outerwear +2, boots +1, sandals -1;
 *                                  hot: light top +1, boots -1, suit/tuxedo -2
 *   profile likes                  favorite color +2, archetype +1
 *   color coordination             -2 per already-picked piece of a clashing
 *                                  saturated family (neutrals/same family: 0)
 * A +2 or more lead decides the slot; a +1 lead only makes an item come up
 * more often (NEAR_TOP_MARGIN).
 */
export function scoreCandidate(item, { preferStyles, occasion, band, profile, picked = [] } = {}) {
    return styleScore(item, preferStyles)
        + occasionScore(item, occasion)
        + temperatureScore(item, band)
        + profileScore(item, profile)
        + colorCoordinationScore(item, picked);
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
 *   - preferStyles: styles the calendar formality favors (e.g. a formal day
 *     prefers "Formal"/"Smart casual"); scored, never a filter (see scoreCandidate)
 * @returns {Array} one item per available core category (+ outerwear when cold)
 */
export function pickOutfitOfTheDay(items = [], seed = todayKey(), opts = {}) {
    const workContext = opts.workContext ?? occasionWorkContext(opts.occasion) ?? isWeekdaySeed(seed);
    const allowedByOccasion = occasionAllows(opts.occasion);
    const band = temperatureBand(opts.tempC, opts.cold);
    const allowedByTemperature = temperatureAllows(band);
    const allowedByProfile = profileAllows(opts.profile);

    const outfit = [];
    const pickFrom = (candidates, slot) => {
        const scores = candidates.map((item) => scoreCandidate(item, {
            preferStyles: opts.preferStyles,
            occasion: opts.occasion,
            band,
            profile: opts.profile,
            picked: outfit,
        }));
        return pickNearTop(candidates, scores, hashString(`${seed}:${slot}`));
    };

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
