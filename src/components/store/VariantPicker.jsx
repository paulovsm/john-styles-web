import React, { useId } from 'react';
import { availableSizes, findVariant, purchasableColors } from '../../storefront/catalog';
import { joinList } from '../../storefront/format';

/** The other color with the most of the sizes this one is missing. */
function colorWithMissingSizes(product, color, missing) {
    return purchasableColors(product)
        .filter((entry) => entry.name !== color)
        .map((entry) => ({ name: entry.name, sizes: availableSizes(product, entry.name).filter((size) => missing.includes(size)) }))
        .filter((entry) => entry.sizes.length > 0)
        .sort((a, b) => b.sizes.length - a.sizes.length)[0] || null;
}

/**
 * Color and size as toggle-button groups. Color is always named in text (the
 * swatch is decoration). Sold-out sizes stay visible, struck through, with a
 * sentence that says where the missing ones do exist. `message` explains a
 * choice the page had to undo (the size does not exist in the new color).
 */
export default function VariantPicker({ product, color, size, onColor, onSize, sizeError, message }) {
    const colorLabelId = useId();
    const sizeLabelId = useId();
    const sizeErrorId = useId();
    const colors = purchasableColors(product);
    const lowStock = findVariant(product, color, size)?.lowStock;

    const inStock = availableSizes(product, color);
    const missing = product.sizes.filter((entry) => findVariant(product, color, entry) && !inStock.includes(entry));
    const elsewhere = colorWithMissingSizes(product, color, missing);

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

            {product.sizes.length > 0 && (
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
                            const available = inStock.includes(entry);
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
                    <div role="status">
                        {message && <p className="st-picker__note">{message}</p>}
                        {lowStock && <p className="st-picker__note st-picker__note--strong">Últimas unidades neste tamanho.</p>}
                    </div>
                    {missing.length > 0 && color && (
                        <p className="st-picker__note">
                            Esgotado em {color.toLowerCase()}: {joinList(missing)}.
                            {elsewhere && (
                                <>
                                    {' '}
                                    <button type="button" className="st-text-btn" onClick={() => onColor(elsewhere.name)}>
                                        Em {elsewhere.name.toLowerCase()} há {joinList(elsewhere.sizes)}
                                    </button>.
                                </>
                            )}
                        </p>
                    )}
                </div>
            )}
        </div>
    );
}
