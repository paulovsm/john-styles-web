import React, { useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Straighten } from '@mui/icons-material';
import { findVariant, purchasableColors } from '../../storefront/catalog';
import { STORE_CONTACT_EMAIL } from '../../storefront/config';
import { bandsFor, recommendSize, validateMeasurements } from '../../storefront/sizeGuide';

const FITS = [
    { value: 'justo', label: 'Mais justo' },
    { value: 'regular', label: 'Regular' },
    { value: 'folgado', label: 'Com folga' },
];

/**
 * "Qual meu tamanho?" on the product page. Suggests a size from height and
 * weight and selects it when it is in stock in the chosen color. When it is
 * not, `onUnavailable` clears whatever size was selected before: the button
 * below must never sell a size other than the one just suggested.
 */
export default function SizeAdvisor({ product, color, onPick, onPickVariant, onUnavailable }) {
    const [open, setOpen] = useState(false);
    const [height, setHeight] = useState('');
    const [weight, setWeight] = useState('');
    const [fit, setFit] = useState('regular');
    const [errors, setErrors] = useState({});
    const [result, setResult] = useState(null);
    const heightRef = useRef(null);
    const weightRef = useRef(null);
    const resultRef = useRef(null);
    const panelId = useId();
    const heightId = useId();
    const weightId = useId();

    const soldSizes = product.sizes;
    // No table entry for any sold size → no recommender (never guess blindly).
    if (!bandsFor(product.id).some((band) => soldSizes.includes(band.size))) return null;

    const submit = (event) => {
        event.preventDefault();
        const nextErrors = validateMeasurements({ height, weight });
        setErrors(nextErrors);
        if (nextErrors.height || nextErrors.weight) {
            setResult(null);
            (nextErrors.height ? heightRef : weightRef).current?.focus();
            return;
        }
        const recommendation = recommendSize({ height, weight, fit, productId: product.id, sizes: soldSizes });
        if (!recommendation) {
            setResult({ kind: 'none' });
            onUnavailable?.();
            return;
        }
        if (findVariant(product, color, recommendation.size)?.available) {
            onPick(recommendation.size);
            setResult({ kind: 'ok', ...recommendation });
            return;
        }
        const otherColor = purchasableColors(product)
            .find((entry) => findVariant(product, entry.name, recommendation.size)?.available);
        onUnavailable?.();
        setResult({ kind: 'soldout', color, otherColor: otherColor?.name || null, ...recommendation });
    };

    const takeOtherColor = () => {
        const { otherColor, size } = result;
        // The button goes away with this click: the result text takes its focus.
        flushSync(() => {
            onPickVariant(otherColor, size);
            setResult({ kind: 'switched', color: otherColor, size });
        });
        resultRef.current?.focus();
    };

    return (
        <div className="st-advisor">
            <button
                type="button"
                className="st-link-btn st-advisor__toggle"
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => setOpen((value) => !value)}
            >
                <Straighten fontSize="small" aria-hidden="true" />
                Qual meu tamanho?
            </button>
            {open && (
                <form id={panelId} className="st-advisor__panel" onSubmit={submit} noValidate>
                    <div className="st-field-row">
                        <div className="st-field">
                            <label htmlFor={heightId}>Altura (cm)</label>
                            <input
                                ref={heightRef}
                                id={heightId}
                                className="st-input"
                                type="number"
                                inputMode="numeric"
                                min="150"
                                max="205"
                                placeholder="178"
                                value={height}
                                onChange={(event) => setHeight(event.target.value)}
                                aria-invalid={Boolean(errors.height) || undefined}
                                aria-describedby={errors.height ? `${heightId}-error` : undefined}
                            />
                            {errors.height && <p id={`${heightId}-error`} className="st-field-error">{errors.height}</p>}
                        </div>
                        <div className="st-field">
                            <label htmlFor={weightId}>Peso (kg)</label>
                            <input
                                ref={weightRef}
                                id={weightId}
                                className="st-input"
                                type="number"
                                inputMode="numeric"
                                min="45"
                                max="140"
                                placeholder="80"
                                value={weight}
                                onChange={(event) => setWeight(event.target.value)}
                                aria-invalid={Boolean(errors.weight) || undefined}
                                aria-describedby={errors.weight ? `${weightId}-error` : undefined}
                            />
                            {errors.weight && <p id={`${weightId}-error`} className="st-field-error">{errors.weight}</p>}
                        </div>
                    </div>
                    <fieldset className="st-fieldset">
                        <legend>Como você gosta do caimento?</legend>
                        <div className="st-choice-row">
                            {FITS.map((entry) => (
                                <button
                                    key={entry.value}
                                    type="button"
                                    className="st-choice"
                                    aria-pressed={fit === entry.value}
                                    onClick={() => setFit(entry.value)}
                                >
                                    {entry.label}
                                </button>
                            ))}
                        </div>
                    </fieldset>
                    <button type="submit" className="st-btn st-btn--outline">Sugerir tamanho</button>
                    <div ref={resultRef} tabIndex={-1} aria-live="polite" className="st-advisor__result">
                        {result?.kind === 'ok' && (
                            <p>
                                <strong>Sugestão: {result.size}.</strong> {result.reason}
                                {result.alternative && ` Entre ${result.size} e ${result.alternative}, fique com ${result.size} para o caimento que você escolheu.`}
                                {' '}Já selecionamos {result.size} para você.
                            </p>
                        )}
                        {result?.kind === 'switched' && (
                            <p>
                                <strong>Tamanho {result.size} em {result.color.toLowerCase()}.</strong>{' '}
                                Já selecionamos para você.
                            </p>
                        )}
                        {result?.kind === 'soldout' && (
                            <p>
                                <strong>Sugestão: {result.size}.</strong> {result.reason}{' '}
                                {result.otherColor
                                    ? `Em ${result.color.toLowerCase()} esse tamanho esgotou; em ${result.otherColor.toLowerCase()} ainda há.`
                                    : 'Esse tamanho está esgotado nesta peça no momento.'}
                            </p>
                        )}
                        {result?.kind === 'soldout' && result.otherColor && (
                            <button type="button" className="st-btn st-btn--outline" onClick={takeOtherColor}>
                                Escolher {result.otherColor.toLowerCase()} {result.size}
                            </button>
                        )}
                        {result?.kind === 'none' && (
                            <p>
                                Suas medidas ficam fora da nossa tabela. Escreva para{' '}
                                <a href={`mailto:${STORE_CONTACT_EMAIL}`}>{STORE_CONTACT_EMAIL}</a> antes de comprar e
                                ajudamos a escolher.
                            </p>
                        )}
                    </div>
                    <p className="st-advisor__note">
                        A conta é feita no seu aparelho: altura e peso não são enviados nem guardados.
                        Sugestão a partir de medidas de referência para camisetas masculinas. Se não servir, você tem
                        7 dias depois de receber para devolver.
                    </p>
                </form>
            )}
        </div>
    );
}
