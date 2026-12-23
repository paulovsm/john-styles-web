import React, { useId } from 'react';
import { findVariant, purchasableColors } from '../../storefront/catalog';

/**
 * Color and size as toggle-button groups. Color is always named in text (the
 * swatch is decoration). Sold-out sizes stay visible — knowing a size exists
 * but is out is information — but are disabled and say so to screen readers.
 */
export default function VariantPicker({ product, color, size, onColor, onSize, sizeError }) {
    const colorLabelId = useId();
    const sizeLabelId = useId();
    const sizeErrorId = useId();
    const colors = purchasableColors(product);
    const selectedVariant = findVariant(product, color, size);

    return (
        <div className="st-picker">
            {colors.length > 0 && (
                <div className="st-picker__group">
                    <p id={colorLabelId} className="st-picker__label">
                        {product.attributes.color}: <strong>{color}</strong>
                    </p>
                    <div className="st-choice-row" role="group" aria-labelledby={colorLabelId}>
                        {colors.map((entry) => (
                            <button
                                key={entry.name}
                                type="button"
                                className="st-choice st-choice--color"
                                aria-pressed={entry.name === color}
                                onClick={() => onColor(entry.name)}
                            >
                                <span className="st-swatch" data-color={entry.name} aria-hidden="true" />
                                {entry.name}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            <div className="st-picker__group">
                <p id={sizeLabelId} className="st-picker__label">
                    {product.attributes.size}{size ? <>: <strong>{size}</strong></> : ''}
                </p>
                <div
                    className="st-choice-row"
                    role="group"
                    aria-labelledby={sizeLabelId}
                    aria-describedby={sizeError ? sizeErrorId : undefined}
                >
                    {product.sizes.map((entry) => {
                        const variant = findVariant(product, color, entry);
                        const available = Boolean(variant?.available);
                        return (
                            <button
                                key={entry}
                                type="button"
                                className="st-choice st-choice--size"
                                aria-pressed={entry === size}
                                disabled={!available}
                                onClick={() => onSize(entry)}
                            >
                                {entry}
                                {!available && <span className="st-sr-only"> (esgotado)</span>}
                            </button>
                        );
                    })}
                </div>
                {sizeError && <p id={sizeErrorId} className="st-field-error" role="alert">{sizeError}</p>}
                {selectedVariant?.lowStock && <p className="st-low-stock">Últimas unidades neste tamanho.</p>}
            </div>
        </div>
    );
}
