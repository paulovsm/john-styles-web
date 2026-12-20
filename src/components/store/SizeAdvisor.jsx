import React, { useId, useState } from 'react';
import { Straighten } from '@mui/icons-material';
import { findVariant, purchasableColors } from '../../storefront/catalog';
import { bandsFor, recommendSize, validateMeasurements } from '../../storefront/sizeGuide';

const FITS = [
    { value: 'justo', label: 'Mais justo' },
    { value: 'regular', label: 'Regular' },
    { value: 'folgado', label: 'Com folga' },
];

/**
 * "Qual meu tamanho?" on the product page. Suggests a size from height and
 * weight, selects it when it is in stock, and says plainly when it is not.
 */
export default function SizeAdvisor({ product, color, onPick, onPickVariant }) {
    const [open, setOpen] = useState(false);
    const [height, setHeight] = useState('');
    const [weight, setWeight] = useState('');
    const [fit, setFit] = useState('regular');
    const [errors, setErrors] = useState({});
    const [result, setResult] = useState(null);
    const panelId = useId();
    const heightId = useId();
    const weightId = useId();
    const fitId = useId();

    const soldSizes = product.sizes;
    // No table entry for any sold size → no recommender (never guess blindly).
    if (!bandsFor(product.id).some((band) => soldSizes.includes(band.size))) return null;

    const submit = (event) => {
        event.preventDefault();
        const nextErrors = validateMeasurements({ height, weight });
        setErrors(nextErrors);
        if (Object.keys(nextErrors).length) {
            setResult(null);
            return;
        }
        const recommendation = recommendSize({ height, weight, fit, productId: product.id, sizes: soldSizes });
        if (!recommendation) {
            setResult({ kind: 'none' });
            return;
        }
        const variant = findVariant(product, color, recommendation.size);
        if (variant?.available) {
            onPick(recommendation.size);
            setResult({ kind: 'ok', ...recommendation });
            return;
        }
        const otherColor = purchasableColors(product)
            .find((entry) => findVariant(product, entry.name, recommendation.size)?.available);
        setResult({ kind: 'soldout', otherColor: otherColor?.name || null, ...recommendation });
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
                        <legend id={fitId}>Como você gosta do caimento?</legend>
                        <div className="st-choice-row" role="group" aria-labelledby={fitId}>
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
                    <div aria-live="polite" className="st-advisor__result">
                        {result?.kind === 'ok' && (
                            <p>
                                <strong>Sugestão: {result.size}.</strong> {result.reason}
                                {result.alternative && ` Entre ${result.size} e ${result.alternative}, fique com ${result.size} para o caimento que você escolheu.`}
                                {' '}Já selecionamos {result.size} para você.
                            </p>
                        )}
                        {result?.kind === 'soldout' && (
                            <p>
                                <strong>Sugestão: {result.size}.</strong> {result.reason}{' '}
                                {result.otherColor
                                    ? `Em ${color.toLowerCase()} esse tamanho esgotou; em ${result.otherColor.toLowerCase()} ainda há.`
                                    : 'Esse tamanho está esgotado nesta peça no momento.'}
                            </p>
                        )}
                        {result?.kind === 'soldout' && result.otherColor && onPickVariant && (
                            <button
                                type="button"
                                className="st-link-btn"
                                onClick={() => {
                                    onPickVariant(result.otherColor, result.size);
                                    setResult({ kind: 'ok', size: result.size, alternative: null, reason: `Trocamos para ${result.otherColor.toLowerCase()}, que tem ${result.size}.` });
                                }}
                            >
                                Escolher {result.otherColor.toLowerCase()} {result.size}
                            </button>
                        )}
                        {result?.kind === 'none' && (
                            <p>
                                Suas medidas ficam fora da nossa tabela. Escreva para a Fleek antes de comprar e
                                ajudamos a escolher.
                            </p>
                        )}
                    </div>
                    <p className="st-advisor__note">
                        Sugestão a partir de medidas de referência para camisetas masculinas. Na dúvida entre dois
                        tamanhos, a troca em 7 dias cobre você.
                    </p>
                </form>
            )}
        </div>
    );
}
