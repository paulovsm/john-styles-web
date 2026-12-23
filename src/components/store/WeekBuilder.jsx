import React, { useId, useMemo, useState } from 'react';
import { displayName, shortLabel } from '../../storefront/config';
import { formatPrice } from '../../storefront/format';
import { useStoreCart } from '../../storefront/StoreCartContext';
import {
    buildSingle,
    buildWeek,
    choicesForDay,
    optionsForSize,
    productsForSize,
    sizesInStock,
    swapDay,
    weekToLines,
    weekTotal,
} from '../../storefront/week';

const optionKey = (option) => `${option.product.id}:${option.variant.id}`;
const optionLabel = (option) => `${shortLabel(option.product)} · ${option.variant.color}`;

const PIECE_CHOICES = [
    { count: 1, label: '1 · só uma peça' },
    { count: 3, label: '3 · lavando no meio' },
    { count: 5, label: '5 · uma por dia' },
];

/**
 * "Monte sua semana": pick a size, get a week built from real stock in that
 * size, adjust any day, add everything in one action. No kit discount is
 * shown because none exists in the store.
 *
 * "1 · só uma peça" is for someone who wants a single piece: they choose
 * which one, and the slot offers only that piece's colors in stock in the size.
 */
export default function WeekBuilder({ products }) {
    const sizes = useMemo(() => sizesInStock(products), [products]);
    const [size, setSize] = useState(() => (sizes.includes('M') ? 'M' : sizes[0] || null));
    const [pieces, setPieces] = useState(5);
    const [chosenProductId, setChosenProductId] = useState(null);
    const [edits, setEdits] = useState({ key: '', days: null });
    const { addItems, busy } = useStoreCart();
    const sizeGroupId = useId();
    const piecesGroupId = useId();
    const productGroupId = useId();

    const single = pieces === 1;
    const inSize = useMemo(() => (size ? productsForSize(products, size) : []), [products, size]);
    // The chosen piece, or the first one with stock in this size when the
    // chosen one has none in it (switching size never leaves an empty pick).
    const productId = inSize.some((product) => product.id === chosenProductId)
        ? chosenProductId
        : inSize[0]?.id ?? null;

    const planKey = `${size}:${pieces}:${single ? productId : ''}`;
    const base = useMemo(() => {
        if (!size) return { days: [], filled: 0 };
        return single ? buildSingle(products, size, productId) : buildWeek(products, size, pieces);
    }, [products, size, pieces, single, productId]);
    const days = edits.key === planKey && edits.days ? edits.days : base.days;
    const options = useMemo(() => {
        if (!size) return [];
        const all = optionsForSize(products, size);
        return single ? all.filter((option) => option.product.id === productId) : all;
    }, [products, size, single, productId]);
    const filled = days.filter((day) => day.option).length;
    const total = weekTotal(days);

    if (sizes.length === 0) {
        return <p className="st-muted">Sem estoque para montar uma semana agora. As peças avulsas aparecem acima quando voltarem.</p>;
    }

    const onSwap = (dayIndex, key) => {
        const option = options.find((entry) => optionKey(entry) === key);
        setEdits({ key: planKey, days: swapDay(days, dayIndex, option) });
    };

    const singleOption = single ? days[0]?.option : null;
    const onAdd = () => addItems(weekToLines(days), {
        label: singleOption
            ? `${displayName(singleOption.product)} ${singleOption.variant.color} ${size}`
            : `Semana com ${filled} ${filled === 1 ? 'peça' : 'peças'}`,
    });
    const slotLabel = (day, index) => {
        if (single) return 'Cor';
        return pieces === 5 ? day.day : `Peça ${index + 1}`;
    };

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
                        {PIECE_CHOICES.map((entry) => (
                            <button
                                key={entry.count}
                                type="button"
                                className="st-choice st-choice--wide"
                                aria-pressed={entry.count === pieces}
                                onClick={() => setPieces(entry.count)}
                            >
                                {entry.label}
                            </button>
                        ))}
                    </div>
                </fieldset>
                {single && (
                    <fieldset className="st-fieldset">
                        <legend id={productGroupId}>Qual peça</legend>
                        <div className="st-choice-row" role="group" aria-labelledby={productGroupId}>
                            {products.map((product) => {
                                const available = inSize.includes(product);
                                return (
                                    <button
                                        key={product.id}
                                        type="button"
                                        className="st-choice st-choice--wide"
                                        aria-pressed={product.id === productId}
                                        disabled={!available}
                                        onClick={() => setChosenProductId(product.id)}
                                    >
                                        {shortLabel(product)}
                                        {!available && <span className="st-sr-only"> (sem estoque em {size})</span>}
                                    </button>
                                );
                            })}
                        </div>
                    </fieldset>
                )}
            </div>

            <ol className="st-week__days">
                {days.map((day, index) => {
                    const choices = choicesForDay(days, index, options);
                    const selectId = `week-day-${index}`;
                    return (
                        <li key={day.day} className="st-week__day">
                            {day.option ? (
                                <label htmlFor={selectId} className="st-week__label">{slotLabel(day, index)}</label>
                            ) : (
                                <span className="st-week__label">{slotLabel(day, index)}</span>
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
                                            {single ? option.variant.color : optionLabel(option)}
                                        </option>
                                    ))}
                                </select>
                            ) : (
                                <p className="st-week__empty">{single ? `Sem esta peça em ${size} agora` : `Sem peça em ${size} para este dia`}</p>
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
            <p className="st-muted st-week__note">
                {single ? 'Preço da peça na loja. Você ajusta a quantidade na sacola.' : 'O valor é a soma das peças. Você ajusta quantidades na sacola.'}
            </p>
        </div>
    );
}
