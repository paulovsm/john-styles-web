import React from 'react';
import { STORE_CONTACT_EMAIL } from '../../storefront/config';

/** Placeholder cards with the exact photo frame, so the layout does not jump. */
export function ShowcaseSkeleton({ count = 3 }) {
    return (
        <div className="st-grid" aria-hidden="true">
            {Array.from({ length: count }, (_, index) => (
                <div key={index} className="st-card st-card--skeleton">
                    <div className="st-photo st-skeleton" />
                    <div className="st-card__body">
                        <div className="st-skeleton st-skeleton--line" />
                        <div className="st-skeleton st-skeleton--line st-skeleton--short" />
                    </div>
                </div>
            ))}
        </div>
    );
}

/**
 * Honest failure state. No cached-looking product, no price: just what
 * happened, a retry and a human contact.
 */
export function StoreError({ title = 'Não conseguimos carregar as peças agora.', onRetry, children }) {
    return (
        <div className="st-error" role="alert">
            <p className="st-error__title">{title}</p>
            <p className="st-muted">
                {children || 'A loja está temporariamente fora do ar. Preços e estoque só aparecem quando confirmados pela loja.'}
            </p>
            <div className="st-error__actions">
                {onRetry && (
                    <button type="button" className="st-btn st-btn--primary" onClick={onRetry}>Tentar de novo</button>
                )}
                <a className="st-btn st-btn--outline" href={`mailto:${STORE_CONTACT_EMAIL}`}>Falar com a Fleek</a>
            </div>
        </div>
    );
}
