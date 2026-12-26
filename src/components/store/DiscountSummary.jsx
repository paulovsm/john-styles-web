import React from 'react';
import { discountStatus, tierPercent } from '../../storefront/discount';
import { formatPrice } from '../../storefront/format';

/** Pieces, tier reached and what is missing for the next one. */
export function DiscountProgress({ count }) {
    const status = discountStatus(count);
    return (
        <p className="st-progress" aria-live="polite">
            <strong>{status.now}</strong>{status.next && ` ${status.next}`}
        </p>
    );
}

/**
 * Subtotal, discount and total, in that order, for a list (<dl>) around it.
 * `amounts` comes from storefront/discount.js.
 */
export function DiscountRows({ amounts }) {
    return (
        <>
            <div>
                <dt>Subtotal</dt>
                <dd>{formatPrice(amounts.subtotal)}</dd>
            </div>
            {amounts.discount > 0 && (
                <div>
                    <dt>{amounts.tier ? `Desconto (${tierPercent(amounts.tier)})` : 'Descontos'}</dt>
                    <dd>− {formatPrice(amounts.discount)}</dd>
                </div>
            )}
            <div className="st-cart-summary__total">
                <dt>{amounts.discount > 0 ? 'Total com desconto' : 'Total'}</dt>
                <dd><strong>{formatPrice(amounts.total)}</strong></dd>
            </div>
        </>
    );
}
