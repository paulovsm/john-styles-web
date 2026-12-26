import React from 'react';
import { DISCOUNT_TIERS } from '../../storefront/config';
import { discountedPrice, tierPercent, tierPieces } from '../../storefront/discount';
import { formatPriceRange } from '../../storefront/format';

/** What one piece costs in each tier of the progressive discount. */
export default function TierPrices({ min, max = min }) {
    return (
        <ul className="st-tiers" aria-label="Preço por peça com desconto">
            {DISCOUNT_TIERS.map((tier) => (
                <li key={tier.minPieces}>
                    <span>{tierPieces(tier)} ({tierPercent(tier)})</span>{' '}
                    <strong>{formatPriceRange(discountedPrice(min, tier), discountedPrice(max, tier))}/peça</strong>
                </li>
            ))}
        </ul>
    );
}
