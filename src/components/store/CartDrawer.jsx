import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Add, DeleteOutline, Remove } from '@mui/icons-material';
import StoreSheet from './StoreSheet';
import { useStoreCart } from '../../storefront/StoreCartContext';
import { canCheckout, cartBlockers, isLineBlocked, lineMessage } from '../../storefront/cart';
import { imageSources } from '../../storefront/catalog';
import { formatPrice } from '../../storefront/format';
import { STORE_CONTACT_EMAIL, STORE_PATH, displayName } from '../../storefront/config';

function CartLine({ line, busy, onQuantity, onRemove }) {
    const blocked = isLineBlocked(line);
    const message = lineMessage(line);
    const atCeiling = line.availableQuantity !== null && line.quantity >= line.availableQuantity;
    const image = line.image ? imageSources(line.image.src, line.image.width) : null;
    const messageId = `cart-line-${line.id}-msg`;
    const name = displayName({ id: line.productId, name: line.name });

    return (
        <li className={`st-cart-line${blocked ? ' is-blocked' : ''}`}>
            <div className="st-cart-line__media">
                {image && (
                    <img
                        src={image.src}
                        srcSet={image.srcSet || undefined}
                        sizes="80px"
                        width={line.image.width || 550}
                        height={line.image.height || 700}
                        alt=""
                        loading="lazy"
                        decoding="async"
                    />
                )}
            </div>
            <div className="st-cart-line__info">
                <p className="st-cart-line__name">{name}</p>
                <p className="st-cart-line__options">{line.options.join(' · ')}</p>
                <p className="st-cart-line__price">{formatPrice(line.total)}</p>
                {message && <p id={messageId} className="st-cart-line__alert" role="status">{message}</p>}
                <div className="st-cart-line__actions">
                    {line.canUpdateQuantity && (
                        <div className="st-stepper" role="group" aria-label={`Quantidade de ${name}`}>
                            <button
                                type="button"
                                className="st-stepper__btn"
                                onClick={() => onQuantity(line.id, line.quantity - 1)}
                                disabled={busy}
                                aria-label="Diminuir quantidade"
                            >
                                <Remove fontSize="small" aria-hidden="true" />
                            </button>
                            <span className="st-stepper__value" aria-live="polite">{line.quantity}</span>
                            <button
                                type="button"
                                className="st-stepper__btn"
                                onClick={() => onQuantity(line.id, line.quantity + 1)}
                                disabled={busy || atCeiling}
                                aria-label="Aumentar quantidade"
                                aria-describedby={atCeiling ? messageId : undefined}
                            >
                                <Add fontSize="small" aria-hidden="true" />
                            </button>
                        </div>
                    )}
                    {line.canRemove && (
                        <button
                            type="button"
                            className="st-link-btn"
                            onClick={() => onRemove(line.id)}
                            disabled={busy}
                        >
                            <DeleteOutline fontSize="small" aria-hidden="true" />
                            Remover<span className="st-sr-only"> {name}</span>
                        </button>
                    )}
                </div>
                {atCeiling && !blocked && (
                    <p id={messageId} className="st-cart-line__hint">Você já tem todas as unidades disponíveis.</p>
                )}
            </div>
        </li>
    );
}

export default function CartDrawer() {
    const {
        cart, status, error, notice, busy, isOpen, close, setQuantity, removeLine, checkout, refresh, dismissNotice,
    } = useStoreCart();
    const [leaving, setLeaving] = useState(false);
    const lines = cart?.lines || [];
    const blockers = cartBlockers(cart);
    const ready = canCheckout(cart);

    // Back from the Nuvemshop checkout, the browser may restore this page from
    // the back/forward cache with "Abrindo checkout…" still disabled. Re-enable
    // it and revalidate the cart (it may have become an order meanwhile).
    useEffect(() => {
        const onPageShow = (event) => {
            if (!event.persisted) return;
            setLeaving(false);
            refresh();
        };
        window.addEventListener('pageshow', onPageShow);
        return () => window.removeEventListener('pageshow', onPageShow);
    }, [refresh]);

    const goToCheckout = async () => {
        setLeaving(true);
        try {
            const { url } = await checkout();
            window.location.assign(url);
        } catch {
            setLeaving(false);
        }
    };

    const footer = lines.length > 0 ? (
        <>
            <dl className="st-cart-summary">
                <div>
                    <dt>Subtotal</dt>
                    <dd>{formatPrice(cart.subtotal)}</dd>
                </div>
                {cart.discount > 0 && (
                    <div>
                        <dt>Descontos</dt>
                        <dd>− {formatPrice(cart.discount)}</dd>
                    </div>
                )}
                <div className="st-cart-summary__note">
                    <dt>Frete</dt>
                    <dd>Calculado no checkout, antes do pagamento</dd>
                </div>
            </dl>
            {blockers.length > 0 && (
                <p className="st-cart-alert" role="status">
                    Ajuste {blockers.length === 1 ? 'a peça marcada' : 'as peças marcadas'} para finalizar.
                </p>
            )}
            <button
                type="button"
                className="st-btn st-btn--primary st-btn--block"
                onClick={goToCheckout}
                disabled={!ready || busy || leaving}
                aria-busy={leaving || undefined}
            >
                {leaving ? 'Abrindo checkout…' : 'Finalizar compra'}
            </button>
            <p className="st-cart-secure">Pagamento por Pix ou cartão no checkout seguro da Nuvemshop.</p>
        </>
    ) : null;

    return (
        <StoreSheet isOpen={isOpen} onClose={close} title="Sacola" footer={footer}>
            {notice && (
                <div className="st-inline-note" role="status">
                    <p>{notice}</p>
                    <button type="button" className="st-link-btn" onClick={dismissNotice}>Entendi</button>
                </div>
            )}
            {error && (
                <div className="st-inline-error" role="alert">
                    <p>{error}</p>
                    <button type="button" className="st-link-btn" onClick={refresh}>Tentar de novo</button>
                </div>
            )}
            {status === 'loading' && !cart && <p className="st-muted" role="status">Carregando sua sacola…</p>}
            {status === 'error' && !cart && (
                <p className="st-muted">
                    Se o problema continuar, escreva para <a href={`mailto:${STORE_CONTACT_EMAIL}`}>{STORE_CONTACT_EMAIL}</a>.
                </p>
            )}
            {status !== 'loading' && lines.length === 0 && status !== 'error' && (
                <div className="st-empty">
                    <p className="st-empty__title">Sua sacola está vazia.</p>
                    <p className="st-muted">Três peças, pensadas para a semana de trabalho. Comece por uma.</p>
                    <Link className="st-btn st-btn--outline" to={`${STORE_PATH}#pecas`} onClick={close}>Ver as peças</Link>
                </div>
            )}
            {lines.length > 0 && (
                <ul className="st-cart-lines" aria-label="Peças na sacola">
                    {lines.map((line) => (
                        <CartLine key={line.id} line={line} busy={busy} onQuantity={setQuantity} onRemove={removeLine} />
                    ))}
                </ul>
            )}
        </StoreSheet>
    );
}
