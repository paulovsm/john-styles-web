import React from 'react';
import { DISCOUNT_COPY, DISCOUNT_TIERS } from '../../storefront/config';
import { tierPercent, tierPieces } from '../../storefront/discount';

/** The progressive discount, right below the opening of the store. */
export default function DiscountBanner() {
    return (
        <section className="st-promo st-shell" aria-labelledby="desconto-titulo">
            <div className="st-promo__box">
                <div>
                    <h2 id="desconto-titulo" className="st-promo__title">{DISCOUNT_COPY.title}</h2>
                    <p className="st-promo__text">{DISCOUNT_COPY.combine} {DISCOUNT_COPY.where}</p>
                </div>
                <ul className="st-promo__tiers">
                    {DISCOUNT_TIERS.map((tier) => (
                        <li key={tier.minPieces}>
                            <strong>{tierPercent(tier)}</strong>{' '}
                            <span>em {tierPieces(tier)}</span>
                        </li>
                    ))}
                </ul>
            </div>
        </section>
    );
}
