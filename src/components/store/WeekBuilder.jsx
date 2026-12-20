import React, { useId, useMemo, useState } from 'react';
import { shortLabel } from '../../storefront/config';
import { formatPrice } from '../../storefront/format';
import { useStoreCart } from '../../storefront/StoreCartContext';
import {
    buildWeek,
    choicesForDay,
    optionsForSize,
    sizesInStock,
    swapDay,
    weekToLines,
    weekTotal,
} from '../../storefront/week';

const optionKey = (option) => `${option.product.id}:${option.variant.id}`;
const optionLabel = (option) => `${shortLabel(option.product)} · ${option.variant.color}`;

/**
 * "Monte sua semana": pick a size, get a week built from real stock in that
 * size, adjust any day, add everything in one action. No kit discount is
 * shown because none exists in the store.
 */
export default function WeekBuilder({ products }) {
    const sizes = useMemo(() => sizesInStock(products), [products]);
    const [size, setSize] = useState(() => (sizes.includes('M') ? 'M' : sizes[0] || null));
    const [pieces, setPieces] = useState(5);
    const [edits, setEdits] = useState({ key: '', days: null });
    const { addItems, busy } = useStoreCart();
    const sizeGroupId = useId();
    const piecesGroupId = useId();

    const planKey = `${size}:${pieces}`;
    const base = useMemo(() => (size ? buildWeek(products, size, pieces) : { days: [], filled: 0 }), [products, size, pieces]);
    const days = edits.key === planKey && edits.days ? edits.days : base.days;
    const options = useMemo(() => (size ? optionsForSize(products, size) : []), [products, size]);
    const filled = days.filter((day) => day.option).length;
    const total = weekTotal(days);

    if (sizes.length === 0) {
        return <p className="st-muted">Sem estoque para montar uma semana agora. As peças avulsas aparecem acima quando voltarem.</p>;
    }

    const onSwap = (dayIndex, key) => {
        const option = options.find((entry) => optionKey(entry) === key);
        setEdits({ key: planKey, days: swapDay(days, dayIndex, option) });
    };

    const onAdd = () => addItems(weekToLines(days), {
        label: `Semana com ${filled} ${filled === 1 ? 'peça' : 'peças'}`,
    });

    return (
        <div className="st-week">
            <div className="st-week__controls">
                <fieldset className="st-fieldset">
                    <legend id={sizeGroupId}>Seu tamanho</legend>
                    <div className="st-choice-row" role="group" aria-labelledby={sizeGroupId}>
                        {sizes.map((entry) => (
                            <button
                                key={entry}
                                type="button"
                                className="st-choice"
                                aria-pressed={entry === size}
                                onClick={() => setSize(entry)}
                            >
                                {entry}
                            </button>
                        ))}
                    </div>
                </fieldset>
                <fieldset className="st-fieldset">
                    <legend id={piecesGroupId}>Peças</legend>
                    <div className="st-choice-row" role="group" aria-labelledby={piecesGroupId}>
                        {[3, 5].map((entry) => (
                            <button
                                key={entry}
                                type="button"
                                className="st-choice st-choice--wide"
                                aria-pressed={entry === pieces}
                                onClick={() => setPieces(entry)}
                            >
                                {entry === 5 ? '5 · uma por dia' : '3 · lavando no meio'}
                            </button>
                        ))}
                    </div>
                </fieldset>
            </div>

            <ol className="st-week__days">
                {days.map((day, index) => {
                    const choices = choicesForDay(days, index, options);
                    const selectId = `week-day-${index}`;
                    return (
                        <li key={day.day} className="st-week__day">
                            {day.option ? (
                                <label htmlFor={selectId} className="st-week__label">{pieces === 5 ? day.day : `Peça ${index + 1}`}</label>
                            ) : (
                                <span className="st-week__label">{pieces === 5 ? day.day : `Peça ${index + 1}`}</span>
                            )}
                            {day.option ? (
                                <select
                                    id={selectId}
                                    className="st-select"
                                    value={optionKey(day.option)}
                                    onChange={(event) => onSwap(index, event.target.value)}
                                >
                                    {choices.map((option) => (
                                        <option key={optionKey(option)} value={optionKey(option)}>
                                            {optionLabel(option)}
                                        </option>
                                    ))}
                                </select>
                            ) : (
                                <p className="st-week__empty">Sem peça em {size} para este dia</p>
                            )}
                        </li>
                    );
                })}
            </ol>

            <div className="st-week__summary" aria-live="polite">
                {filled < days.length && (
                    <p className="st-week__shortfall">
                        Em {size}, o estoque de agora monta {filled} de {days.length} {pieces === 5 ? 'dias' : 'peças'}.
                    </p>
                )}
                <p className="st-week__total">
                    <span>{filled} {filled === 1 ? 'peça' : 'peças'}</span>
                    <strong>{formatPrice(total)}</strong>
                </p>
            </div>
            <button
                type="button"
                className="st-btn st-btn--primary st-btn--block"
                onClick={onAdd}
                disabled={filled === 0 || busy}
            >
                Adicionar {filled === 1 ? 'a peça' : `as ${filled} peças`} à sacola
            </button>
            <p className="st-muted st-week__note">O valor é a soma das peças. Você ajusta quantidades na sacola.</p>
        </div>
    );
}
