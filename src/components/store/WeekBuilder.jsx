import React, { useMemo, useState } from 'react';
import { DiscountProgress, DiscountRows } from './DiscountSummary';
import { displayName, shortLabel } from '../../storefront/config';
import { linesToSet, quantityInCart } from '../../storefront/cart';
import { countPieces as pieces, discountedPrice, withDiscount } from '../../storefront/discount';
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
    { count: 1, text: 'só uma peça' },
    { count: 3, text: 'lavando no meio' },
    { count: 5, text: 'uma por dia' },
];

/**
 * "Monte sua semana": pick a size, get a week built from real stock in that
 * size (rules in storefront/week.js), adjust any day, add everything in one
 * action. The amounts carry the progressive discount this number of pieces
 * reaches on its own (rules in storefront/discount.js).
 *
 * "1 · só uma peça" is for someone who wants a single piece: they choose
 * which one, and the slot offers only that piece's colors in stock in the size.
 *
 * What is already in the bag counts: the button only adds what is missing, so
 * tapping it twice never buys two weeks.
 */
export default function WeekBuilder({ products, initialSize = null }) {
    const sizes = useMemo(() => sizesInStock(products), [products]);
    const [size, setSize] = useState(() => [initialSize, 'M', sizes[0]].find((entry) => sizes.includes(entry)) ?? null);
    const [count, setCount] = useState(5);
    const [chosenProductId, setChosenProductId] = useState(null);
    const [edits, setEdits] = useState({ key: '', days: null });
    const [failure, setFailure] = useState('');
    const [adding, setAdding] = useState(false);
    const { cart, addItems, open, busy } = useStoreCart();

    const single = count === 1;
    const inSize = useMemo(() => (size ? productsForSize(products, size) : []), [products, size]);
    // The shopper's own choice stays when the size changes, even without stock
    // in the new one: swapping the piece on their behalf could sell the wrong one.
    const productId = chosenProductId ?? inSize[0]?.id ?? null;
    const chosen = products.find((product) => product.id === productId);

    const planKey = `${size}:${count}:${single ? productId : ''}`;
    const base = useMemo(
        () => (single ? buildSingle(products, size, productId) : buildWeek(products, size, count)),
        [products, size, count, single, productId],
    );
    const edited = edits.key === planKey ? edits.days : null;
    const days = edited || base.days;
    const options = useMemo(
        () => optionsForSize(products, size).filter((option) => !single || option.product.id === productId),
        [products, size, single, productId],
    );

    if (sizes.length === 0) {
        return <p className="st-muted">Sem estoque para montar uma semana agora. As peças avulsas aparecem acima quando voltarem.</p>;
    }

    const filled = days.filter((day) => day.option).length;
    const lines = weekToLines(days);
    const missing = linesToSet(cart, lines, 'complete')
        .reduce((sum, line) => sum + line.quantity - quantityInCart(cart, line.variantId), 0);
    const inBag = filled - missing;
    const amounts = withDiscount(weekTotal(days), filled);

    /** Any change to the plan makes the last failure message old news. */
    const change = (apply) => {
        setFailure('');
        apply();
    };
    const onSwap = (dayIndex, key) => change(() => {
        const option = options.find((entry) => optionKey(entry) === key);
        setEdits({ key: planKey, days: swapDay(days, dayIndex, option) });
    });

    const singleOption = single ? days[0]?.option : null;
    const singleName = singleOption && [displayName(singleOption.product), singleOption.variant.color, size].filter(Boolean);
    const onAdd = async () => {
        if (busy) return;
        if (missing === 0) {
            open();
            return;
        }
        setFailure('');
        setAdding(true);
        const result = await addItems(lines, {
            label: singleName ? singleName.join(', ') : `Semana com ${pieces(filled)}`,
            intent: 'complete',
        });
        setAdding(false);
        if (result.status === 'failed') setFailure(`Não conseguimos adicionar. ${result.message}`);
    };

    const slotLabel = (day, index) => {
        if (single) return 'Cor';
        return count === 5 ? day.day : `Peça ${index + 1}`;
    };
    const buttonText = () => {
        if (adding) return 'Adicionando…';
        if (filled > 0 && missing === 0) return 'Ver sacola';
        if (inBag > 0) return missing === 1 ? 'Adicionar a peça que falta' : `Adicionar as ${missing} peças que faltam`;
        return filled <= 1 ? 'Adicionar a peça à sacola' : `Adicionar as ${filled} peças à sacola`;
    };
    const bagText = () => {
        if (inBag <= 0) return '';
        if (missing === 0) return single ? 'Esta peça já está na sua sacola.' : 'Esta semana já está na sua sacola.';
        return `${pieces(inBag)} desta semana já ${inBag === 1 ? 'está' : 'estão'} na sua sacola.`;
    };

    return (
        <div className="st-week">
            <div className="st-week__controls">
                <fieldset className="st-fieldset">
                    <legend>Seu tamanho</legend>
                    <div className="st-choice-row">
                        {sizes.map((entry) => (
                            <button
                                key={entry}
                                type="button"
                                className="st-choice"
                                aria-pressed={entry === size}
                                onClick={() => change(() => setSize(entry))}
                            >
                                {entry}
                            </button>
                        ))}
                    </div>
                </fieldset>
                <fieldset className="st-fieldset">
                    <legend>Quantas peças?</legend>
                    <div className="st-choice-trio">
                        {PIECE_CHOICES.map((entry) => (
                            <button
                                key={entry.count}
                                type="button"
                                className="st-choice st-choice--stack"
                                aria-pressed={entry.count === count}
                                onClick={() => change(() => setCount(entry.count))}
                            >
                                <span className="st-choice__number">{entry.count}</span>{' '}
                                <span className="st-sr-only">·</span>{' '}
                                <span className="st-choice__text">{entry.text}</span>
                            </button>
                        ))}
                    </div>
                </fieldset>
                {single && (
                    <fieldset className="st-fieldset st-week__piece">
                        <legend>Qual peça?</legend>
                        <div className="st-choice-trio">
                            {products.map((product) => {
                                const available = inSize.includes(product);
                                const selected = product.id === productId;
                                return (
                                    <button
                                        key={product.id}
                                        type="button"
                                        className="st-choice st-choice--stack"
                                        aria-pressed={selected}
                                        disabled={!available && !selected}
                                        onClick={() => change(() => setChosenProductId(product.id))}
                                    >
                                        <span className="st-choice__name">{shortLabel(product)}</span>{' '}
                                        {!available && <span className="st-choice__text">sem {size}</span>}
                                    </button>
                                );
                            })}
                        </div>
                    </fieldset>
                )}
            </div>

            {/* Said before the days, so a short week is explained and not discovered. */}
            <div className="st-week__stock" role="status">
                {single && filled === 0 && chosen && (
                    <p>{shortLabel(chosen)} não tem {size} em estoque agora. Escolha outra peça ou outro tamanho.</p>
                )}
                {!single && filled < days.length && (
                    <p>
                        Em {size}, o estoque de agora monta {filled} de {days.length} {count === 5 ? 'dias' : 'peças'}
                        {base.unitsInStock > filled ? ', sem repetir a mesma peça em dias seguidos' : ''}.
                    </p>
                )}
                {!single && !edited && base.repeatsColor && (
                    <p>No tamanho {size}, o estoque de hoje não dá para alternar as cores todos os dias.</p>
                )}
            </div>

            {filled > 0 && (
                <ol className="st-week__days">
                    {days.map((day, index) => {
                        if (!day.option) return null;
                        const selectId = `week-day-${index}`;
                        return (
                            <li key={day.day} className="st-week__day">
                                <label htmlFor={selectId} className="st-week__label">{slotLabel(day, index)}</label>
                                <select
                                    id={selectId}
                                    className="st-select"
                                    value={optionKey(day.option)}
                                    onChange={(event) => onSwap(index, event.target.value)}
                                >
                                    {choicesForDay(days, index, options).map((option) => (
                                        <option key={optionKey(option)} value={optionKey(option)}>
                                            {single ? option.variant.color : optionLabel(option)}
                                        </option>
                                    ))}
                                </select>
                                <p className="st-week__price">
                                    {amounts.tier && (
                                        <><s aria-label={`De ${formatPrice(day.option.variant.price)}`}>{formatPrice(day.option.variant.price)}</s>{' '}</>
                                    )}
                                    <span>{formatPrice(discountedPrice(day.option.variant.price, amounts.tier))}</span>
                                </p>
                            </li>
                        );
                    })}
                </ol>
            )}

            {filled > 0 && (
                <div className="st-week__summary" aria-live="polite">
                    <p className="st-week__what">{singleName ? singleName.join(' · ') : `${pieces(filled)} no tamanho ${size}`}</p>
                    <DiscountProgress count={filled} />
                    <dl className="st-cart-summary">
                        <DiscountRows amounts={amounts} />
                    </dl>
                    {bagText() && <p className="st-week__in-bag">{bagText()}</p>}
                </div>
            )}
            <button
                type="button"
                className="st-btn st-btn--primary st-btn--block"
                onClick={onAdd}
                disabled={filled === 0}
                aria-disabled={busy || undefined}
            >
                {buttonText()}
            </button>
            {failure && <p className="st-field-error" role="alert">{failure}</p>}
            <p className="st-muted st-week__note">
                As outras peças da sua sacola também contam para o desconto. Você ajusta quantidades na sacola.
            </p>
        </div>
    );
}
