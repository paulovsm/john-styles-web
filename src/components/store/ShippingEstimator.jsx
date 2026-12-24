import React, { useId, useRef, useState } from 'react';
import { LocalShippingOutlined } from '@mui/icons-material';
import { fetchShippingOptions, normalizeZip } from '../../storefront/storeApi';
import { formatDeliveryWindow, formatPrice, formatZip } from '../../storefront/format';

/**
 * Real shipping quote for one variant (the Storefront API quotes per variant,
 * not per cart). Shows the API's options as they come; free shipping is
 * only "Grátis" when the API says the price is zero.
 */
export default function ShippingEstimator({ variant, quantity = 1 }) {
    const [zip, setZip] = useState('');
    const [state, setState] = useState({ status: 'idle' });
    const inputRef = useRef(null);
    const inputId = useId();
    const errorId = useId();
    const loading = state.status === 'loading';

    const submit = async (event) => {
        event.preventDefault();
        if (loading) return;
        if (normalizeZip(zip).length !== 8) {
            setState({ status: 'error', message: 'Digite um CEP com 8 números.' });
            inputRef.current?.focus();
            return;
        }
        setState({ status: 'loading' });
        try {
            const options = await fetchShippingOptions({ variantId: variant.id, quantity, zipCode: zip });
            setState(options.length
                ? { status: 'ready', options }
                : { status: 'error', message: 'Não há entrega disponível para este CEP pela loja.' });
        } catch (error) {
            setState({
                status: 'error',
                message: error?.code === 'INVALID_ZIP'
                    ? 'Não encontramos esse CEP. Confira os números.'
                    : 'Não conseguimos calcular o frete agora. Tente de novo em instantes.',
            });
        }
    };

    return (
        <form className="st-shipping" onSubmit={submit} noValidate>
            <label htmlFor={inputId} className="st-shipping__label">
                <LocalShippingOutlined fontSize="small" aria-hidden="true" />
                Calcular frete e prazo
            </label>
            <div className="st-inline-form">
                <input
                    ref={inputRef}
                    id={inputId}
                    className="st-input"
                    type="text"
                    inputMode="numeric"
                    autoComplete="postal-code"
                    placeholder="00000-000"
                    maxLength={9}
                    value={zip}
                    onChange={(event) => setZip(formatZip(event.target.value))}
                    aria-invalid={state.status === 'error' || undefined}
                    aria-describedby={state.status === 'error' ? errorId : undefined}
                />
                <button type="submit" className="st-btn st-btn--outline" aria-disabled={loading || undefined}>
                    {loading ? 'Calculando…' : 'Calcular'}
                </button>
            </div>
            <div aria-live="polite">
                {state.status === 'error' && <p id={errorId} className="st-field-error">{state.message}</p>}
                {state.status === 'ready' && (
                    <ul className="st-shipping__options">
                        {state.options.map((option) => (
                            <li key={option.code}>
                                <span className="st-shipping__name">
                                    {option.name}{option.detail ? ` · ${option.detail}` : ''}
                                    <span className="st-shipping__when">{formatDeliveryWindow(option)}</span>
                                </span>
                                <strong>{option.price === 0 ? 'Grátis' : formatPrice(option.price)}</strong>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </form>
    );
}
