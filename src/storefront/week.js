import { PRODUCT_IDS } from './config.js';

/**
 * "Monte sua semana": a work week built only from what is in stock in the
 * shopper's size. Pure and deterministic: the same stock and size always give
 * the same proposal.
 *
 * What makes a good week, in this order:
 *   1. Real stock only, and as many days filled as it allows.
 *   2. Never the same piece in the same color two days in a row. A day stays
 *      empty (and is reported) before this rule is broken.
 *   3. Colors alternate. When one color is short, its units split the runs of
 *      the other one instead of leaving a whole stretch in a single color.
 *   4. Not the same model two days in a row.
 *   5. As many different pieces as possible, instead of repeated units.
 *   6. The model suits the day (DAY_PLAN).
 */

export const WEEKDAYS = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta'];

/**
 * Preferred model per day, from the uses described in the fabric guide: the
 * light one opens and closes the week (commute, after-work), the structured
 * one takes the usual meeting days, and the collar goes in the middle.
 */
const DAY_PLAN = [PRODUCT_IDS.modal, PRODUCT_IDS.egyptian, PRODUCT_IDS.polo, PRODUCT_IDS.egyptian, PRODUCT_IDS.modal];

/** Colors tried first when everything else is equal. */
const COLOR_PREFERENCE = ['Preto', 'Azul Marinho'];

/**
 * Cost of breaking each rule. The gaps are wide enough that no number of
 * smaller breaches ever outweighs a more important one in a five-day week.
 */
const COST = Object.freeze({
    emptyDay: 1_000_000,
    earlyEmptyDay: 100_000, // per day still ahead: empty days go to the end of the week
    colorRun: 1_000,
    sameModel: 100,
    repeatedPiece: 10,
    offPlan: 1,
});

/** Three models in four colors, fully in stock. Keeps the search instant on a phone. */
const MAX_CANDIDATES = 12;

function stockOf(variant) {
    return variant.stock === null ? Infinity : variant.stock;
}

/** Every purchasable (product, variant) pair in a size. */
export function optionsForSize(products, size) {
    const options = [];
    for (const product of products) {
        for (const variant of product.variants) {
            if (variant.size === size && variant.available && variant.price !== null) {
                options.push({ product, variant });
            }
        }
    }
    return options;
}

/** Sizes in which at least one product can be bought, in catalog order. */
export function sizesInStock(products) {
    const ordered = [];
    for (const product of products) {
        for (const size of product.sizes) {
            if (!ordered.includes(size)) ordered.push(size);
        }
    }
    return ordered.filter((size) => optionsForSize(products, size).length > 0);
}

function colorRank(option) {
    const index = COLOR_PREFERENCE.indexOf(option.variant.color);
    return index >= 0 ? index : COLOR_PREFERENCE.length;
}

const sameColor = (a, b) => Boolean(a && b && a.variant.color && a.variant.color === b.variant.color);

/** How many days in a row, ending at the last pick, already share `option`'s color. */
function colorRunLength(picks, option) {
    let run = 0;
    for (let index = picks.length - 1; index >= 0 && sameColor(picks[index], option); index -= 1) run += 1;
    return run;
}

/** Extra cost of taking `option` (or leaving the day empty) after `picks`. */
function stepCost(picks, option, dayCount) {
    const index = picks.length;
    if (!option) return COST.emptyDay + COST.earlyEmptyDay * (dayCount - 1 - index);
    const run = colorRunLength(picks, option);
    const repeats = picks.filter((pick) => pick === option).length;
    return (run > 0 ? (2 * run - 1) * COST.colorRun : 0) // long runs cost more than several short ones
        + (picks.at(-1)?.product.id === option.product.id ? COST.sameModel : 0)
        + 2 * repeats * COST.repeatedPiece
        + (option.product.id === DAY_PLAN[index] ? 0 : COST.offPlan);
}

/**
 * Tries every week the stock allows and keeps the cheapest one. At most five
 * days and MAX_CANDIDATES options, and a branch stops as soon as it is no
 * better than the best week found.
 *
 * @param {Array} products normalized products
 * @param {string} size
 * @param {number} pieces 1–5
 * @returns {{days: Array<{day:string, option:object|null}>, filled:number, repeatsColor:boolean, unitsInStock:number}}
 *   repeatsColor: some neighbouring days share a color because the stock leaves no alternative.
 */
export function buildWeek(products, size, pieces = 5) {
    const dayCount = Math.max(1, Math.min(WEEKDAYS.length, Math.round(pieces)));
    const all = optionsForSize(products, size);
    const candidates = [...all].sort((a, b) => colorRank(a) - colorRank(b)).slice(0, MAX_CANDIDATES);
    // On each day the planned model is tried first, so it also wins the ties.
    const orderFor = DAY_PLAN.map((productId) => [
        ...candidates.filter((option) => option.product.id === productId),
        ...candidates.filter((option) => option.product.id !== productId),
        null,
    ]);

    let best = { cost: Infinity, picks: [] };
    const visit = (picks, cost) => {
        if (cost >= best.cost) return;
        if (picks.length === dayCount) {
            best = { cost, picks };
            return;
        }
        for (const option of orderFor[picks.length]) {
            if (option) {
                if (picks.at(-1) === option) continue;
                if (picks.filter((pick) => pick === option).length >= stockOf(option.variant)) continue;
            }
            visit([...picks, option], cost + stepCost(picks, option, dayCount));
        }
    };
    visit([], 0);

    return {
        days: best.picks.map((option, index) => ({ day: WEEKDAYS[index], option })),
        filled: best.picks.filter(Boolean).length,
        repeatsColor: best.picks.some((option, index) => sameColor(option, best.picks[index - 1])),
        unitsInStock: all.reduce((sum, option) => sum + stockOf(option.variant), 0),
    };
}

/** Products with at least one purchasable variant in a size. */
export function productsForSize(products, size) {
    const ids = new Set(optionsForSize(products, size).map((option) => option.product.id));
    return products.filter((product) => ids.has(product.id));
}

/**
 * "Só uma peça": a one-slot plan for a chosen product, in the same shape as
 * buildWeek so the rest of the flow (swap, lines, total) is shared. Picks
 * black or navy when in stock, then any color. When the product has nothing
 * in the size, the slot is empty, never faked.
 *
 * @returns {{days: Array<{day:string, option:object|null}>, filled:number, repeatsColor:boolean, unitsInStock:number}}
 */
export function buildSingle(products, size, productId) {
    const options = optionsForSize(products, size).filter((option) => option.product.id === productId);
    const option = [...options].sort((a, b) => colorRank(a) - colorRank(b))[0] || null;
    return {
        days: [{ day: 'Peça', option }],
        filled: option ? 1 : 0,
        repeatsColor: false,
        unitsInStock: options.reduce((sum, entry) => sum + stockOf(entry.variant), 0),
    };
}

/**
 * Replaces one day's piece, keeping the plan within stock. Returns the new
 * days array, or the same array when the choice is not in stock anymore.
 */
export function swapDay(days, dayIndex, option) {
    if (!option) return days;
    const planned = days.reduce((count, day, index) =>
        index !== dayIndex && day.option?.variant.id === option.variant.id ? count + 1 : count, 0);
    if (planned + 1 > stockOf(option.variant)) return days;
    return days.map((day, index) => (index === dayIndex ? { ...day, option } : day));
}

/** Options a given day may switch to (stock left once the other days are counted). */
export function choicesForDay(days, dayIndex, options) {
    return options.filter((option) => {
        const planned = days.reduce((count, day, index) =>
            index !== dayIndex && day.option?.variant.id === option.variant.id ? count + 1 : count, 0);
        return planned < stockOf(option.variant);
    });
}

/** Aggregates the plan into cart items: [{productId, variantId, quantity, stock}]. */
export function weekToLines(days) {
    const lines = new Map();
    for (const { option } of days) {
        if (!option) continue;
        const key = option.variant.id;
        const line = lines.get(key)
            || { productId: option.product.id, variantId: option.variant.id, quantity: 0, stock: option.variant.stock };
        line.quantity += 1;
        lines.set(key, line);
    }
    return [...lines.values()];
}

export function weekTotal(days) {
    return days.reduce((sum, { option }) => sum + (option ? option.variant.price : 0), 0);
}
