import { DISCOUNT_TIERS } from './config.js';

/**
 * The progressive discount: tiers, math and wording, for every place that
 * shows it (showcase, product page, week builder, bag and the text the server
 * writes). Pure, and shared with the serverless functions.
 *
 * Prices always come in as an argument, from the API. Sums are made in cents,
 * rounded half up. The discount is taken once, from the subtotal of all the
 * pieces together; the price per piece is that same percentage on one piece,
 * so times the quantity it may differ from the total by a cent or so.
 */

const toCents = (value) => Math.round(value * 100);
const isPrice = (value) => typeof value === 'number' && Number.isFinite(value);

/** "1 peça", "3 peças". */
export const countPieces = (count) => `${count} ${count === 1 ? 'peça' : 'peças'}`;

/** The tier a number of pieces reaches; null below the first one. */
export function tierFor(count) {
    return DISCOUNT_TIERS.findLast((tier) => count >= tier.minPieces) ?? null;
}

/** The tier after the current one and how many pieces are missing; null at the top. */
export function nextTier(count) {
    const tier = DISCOUNT_TIERS.find((entry) => count < entry.minPieces);
    return tier ? { tier, missing: tier.minPieces - count } : null;
}

const discountCents = (cents, tier) => (tier ? Math.round((cents * tier.percent) / 100) : 0);

/** Price of one piece in a tier (null tier = full price); null when the price is missing. */
export function discountedPrice(price, tier) {
    if (!isPrice(price)) return null;
    const cents = toCents(price);
    return (cents - discountCents(cents, tier)) / 100;
}

/** What `count` pieces that add up to `subtotal` cost together. */
export function withDiscount(subtotal, count) {
    const tier = tierFor(count);
    if (!isPrice(subtotal)) return { tier, subtotal: null, discount: 0, total: null };
    const cents = toCents(subtotal);
    const discount = discountCents(cents, tier);
    return { tier, subtotal: cents / 100, discount: discount / 100, total: (cents - discount) / 100 };
}

/**
 * The same for the bag. When Nuvemshop already answers with a discount, its
 * figure is the one shown and nothing is taken twice. If that figure is not
 * the tier's (a coupon, a changed promotion), `tier` is null: the bag then
 * shows the amount without claiming a percentage.
 */
export function bagDiscount(cart) {
    const expected = withDiscount(cart.subtotal, cart.totalQuantity);
    if (!(cart.discount > 0) || expected.subtotal === null) return expected;
    const cents = toCents(cart.discount);
    // Rounding piece by piece, as a store may do, moves the sum by up to a cent each.
    const isTier = expected.tier !== null
        && Math.abs(cents - toCents(expected.discount)) <= cart.totalQuantity;
    return {
        tier: isTier ? expected.tier : null,
        subtotal: expected.subtotal,
        discount: cents / 100,
        total: (toCents(expected.subtotal) - cents) / 100,
    };
}

export const tierPercent = (tier) => `${tier.percent}% OFF`;
export const tierPieces = (tier) => `${tier.minPieces}+ peças`;

/** Where a number of pieces stands: what it has now, and what is missing for more. */
export function discountStatus(count) {
    const tier = tierFor(count);
    const next = nextTier(count);
    const now = tier ? `${countPieces(count)}: ${tierPercent(tier)} em todas.` : `${countPieces(count)}: ainda sem desconto.`;
    if (!next) return { now, next: '' };
    const verb = next.missing === 1 ? 'Falta' : 'Faltam';
    return { now, next: `${verb} ${countPieces(next.missing)} para ${tierPercent(next.tier)}.` };
}
