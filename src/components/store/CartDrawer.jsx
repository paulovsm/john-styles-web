import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Add, DeleteOutline, Remove } from '@mui/icons-material';
import { DiscountProgress, DiscountRows } from './DiscountSummary';
import StoreSheet from './StoreSheet';
import { useStoreCart } from '../../storefront/StoreCartContext';
import { useBagFromLink } from '../../storefront/useBagFromLink';
import { useStoreProducts } from '../../storefront/useCatalog';
import { canCheckout, cartBlockers, isLineBlocked, lineMessage } from '../../storefront/cart';
import { imageForColor, imageSources } from '../../storefront/catalog';
import { bagDiscount, discountedPrice, tierPercent } from '../../storefront/discount';
import { formatPrice } from '../../storefront/format';
import { STORE_CONTACT_EMAIL, STORE_PATH, displayName } from '../../storefront/config';

/**
 * Photo of the piece in the color that is in the bag. The API sends the
 * product's main photo when the variant has none of its own, so a navy polo
 * would show up in black: the catalog, which knows the color of each photo,
 * goes first.
 */
function linePhoto(line, products) {
    const product = products.find((entry) => entry.id === line.productId);
    const color = product?.variants.find((variant) => variant.id === line.variantId)?.color;
    return (color && imageForColor(product, color)) || line.image;
}

function CartLine({ line, photo, tier, busy, onQuantity, onRemove }) {
    const blocked = isLineBlocked(line);
    const message = lineMessage(line);
    const atCeiling = line.availableQuantity !== null && line.quantity >= line.availableQuantity;
    const image = photo ? imageSources(photo.src, photo.width) : null;
    const messageId = `cart-line-${line.id}-msg`;
    const name = displayName({ id: line.productId, name: line.name });
    // Two lines of the same piece differ only by color and size: every control says which one it is.
    const label = [name, ...line.options].join(', ');

    return (
        <li className={`st-cart-line${blocked ? ' is-blocked' : ''}`}>
            <div className="st-cart-line__media">
                {image && (
                    <img
                        src={image.src}
                        srcSet={image.srcSet || undefined}
                        sizes="80px"
                        width={photo.width || 550}
                        height={photo.height || 700}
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
                {tier && line.unitPrice !== null && (
                    <p className="st-cart-line__hint">
                        {formatPrice(discountedPrice(line.unitPrice, tier))} por peça com {tierPercent(tier)}
                    </p>
                )}
                {message && <p id={messageId} className="st-cart-line__alert" role="status">{message}</p>}
                <div className="st-cart-line__actions">
                    {line.canUpdateQuantity && (
                        <div className="st-stepper" role="group" aria-label={`Quantidade de ${label}`}>
                            <button
                                type="button"
                                className="st-stepper__btn"
                                onClick={() => onQuantity(line.id, line.quantity - 1, label)}
                                aria-disabled={busy || undefined}
                                aria-label="Diminuir quantidade"
                            >
                                <Remove fontSize="small" aria-hidden="true" />
                            </button>
                            <span className="st-stepper__value" aria-live="polite">{line.quantity}</span>
                            <button
                                type="button"
                                className="st-stepper__btn"
                                onClick={() => onQuantity(line.id, line.quantity + 1, label)}
                                disabled={atCeiling}
                                aria-disabled={busy || undefined}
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
                            onClick={() => onRemove(line.id, label)}
                            aria-disabled={busy || undefined}
                        >
                            <DeleteOutline fontSize="small" aria-hidden="true" />
                            Remover <span className="st-sr-only">{label}</span>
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
        announcement, cart, status, error, notice, paying, busy, isOpen, close,
        setQuantity, removeLine, checkout, refresh, retry, startNewBag, dismissNotice,
    } = useStoreCart();
    const catalog = useStoreProducts();
    const link = useBagFromLink(catalog);
    const [leaving, setLeaving] = useState(false);
    const sheetRef = useRef(null);
    const lines = cart?.lines || [];
    const blockers = cartBlockers(cart);
    const ready = canCheckout(cart);
    const amounts = lines.length > 0 ? bagDiscount(cart) : null;
    const products = catalog.status === 'ready' ? catalog.data : [];

    // Back from the Nuvemshop checkout, the browser may restore this page from
    // the back/forward cache with "Abrindo checkout…" still on. Release it and
    // revalidate the cart (it may have become an order meanwhile).
    useEffect(() => {
        const onPageShow = (event) => {
            if (!event.persisted) return;
            setLeaving(false);
            refresh();
        };
        window.addEventListener('pageshow', onPageShow);
        return () => window.removeEventListener('pageshow', onPageShow);
    }, [refresh]);

    // While the store answers, controls keep the keyboard focus (aria-disabled,
    // not disabled) and ignore the tap. A line that leaves takes its buttons
    // with it, so the focus goes back to the bag itself.
    const change = async (lineId, quantity, label) => {
        if (busy) return;
        await setQuantity(lineId, quantity, label);
        if (quantity <= 0) sheetRef.current?.focus();
    };
    const remove = async (lineId, label) => {
        if (busy) return;
        await removeLine(lineId, label);
        sheetRef.current?.focus();
    };

    const goToCheckout = async () => {
        if (busy || leaving) return;
        setLeaving(true);
        try {
            const { url } = await checkout();
            window.location.assign(url);
        } catch {
            setLeaving(false);
        }
    };

    // Nothing to pay for yet: the pieces the shopper came for are not in.
    if (link.filling) {
        return (
            <StoreSheet ref={sheetRef} isOpen={isOpen} onClose={close} title="Sacola">
                <p className="st-muted" role="status">Montando a sacola do link…</p>
            </StoreSheet>
        );
    }

    const footer = lines.length > 0 ? (
        <>
            {/* A discount that is not the tier's speaks for itself: no percentage is claimed for it. */}
            {(amounts.tier || amounts.discount === 0) && <DiscountProgress count={cart.totalQuantity} />}
            <dl className="st-cart-summary">
                <DiscountRows amounts={amounts} />
                <div className="st-cart-summary__note">
                    <dt>Frete</dt>
                    <dd>Calculado na próxima etapa, antes do pagamento</dd>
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
                disabled={!ready}
                aria-disabled={busy || leaving || undefined}
                aria-busy={leaving || undefined}
            >
                {leaving ? 'Abrindo checkout…' : 'Finalizar compra'}
            </button>
            <p className="st-cart-secure">Pagamento por Pix, cartão ou boleto no checkout seguro da Nuvemshop.</p>
        </>
    ) : null;

    return (
        <StoreSheet ref={sheetRef} isOpen={isOpen} onClose={close} title="Sacola" description={announcement} footer={footer}>
            {notice && (
                <div className="st-inline-note" role="status">
                    <p>{notice.text}</p>
                    {notice.checkoutUrl && <a className="st-link-btn" href={notice.checkoutUrl}>Voltar ao pagamento</a>}
                    <button type="button" className="st-link-btn" onClick={dismissNotice}>Entendi</button>
                </div>
            )}
            {link.failure && (
                <div className="st-inline-error" role="alert">
                    <p>Não conseguimos montar a sacola do link. {link.failure}</p>
                    <button type="button" className="st-link-btn" onClick={link.retry}>Tentar de novo</button>
                </div>
            )}
            {error && !link.failure && (
                <div className="st-inline-error" role="alert">
                    <p>{error}</p>
                    <button type="button" className="st-link-btn" onClick={() => { if (!busy) retry(); }} aria-disabled={busy || undefined}>
                        Tentar de novo
                    </button>
                </div>
            )}
            {paying && (
                <div className="st-empty">
                    <p className="st-empty__title">Você tem um pagamento em andamento.</p>
                    <p className="st-muted">A sacola fica guardada até ele terminar.</p>
                    {paying.checkoutUrl && <a className="st-btn st-btn--primary" href={paying.checkoutUrl}>Voltar ao pagamento</a>}
                    <button type="button" className="st-btn st-btn--outline" onClick={startNewBag}>Começar outra sacola</button>
                </div>
            )}
            {status === 'loading' && !cart && <p className="st-muted" role="status">Carregando sua sacola…</p>}
            {status === 'error' && !cart && (
                <p className="st-muted">
                    Se o problema continuar, escreva para <a href={`mailto:${STORE_CONTACT_EMAIL}`}>{STORE_CONTACT_EMAIL}</a>.
                </p>
            )}
            {status === 'ready' && lines.length === 0 && !error && !paying && !link.failure && (
                <div className="st-empty">
                    <p className="st-empty__title">Sua sacola está vazia.</p>
                    <p className="st-muted">Peças pensadas para a semana de trabalho. Comece por uma.</p>
                    {/* An address without the open bag closes it; `replace` keeps "back" from reopening it. */}
                    <Link className="st-btn st-btn--outline" to={`${STORE_PATH}#pecas`} replace>Ver as peças</Link>
                </div>
            )}
            {lines.length > 0 && (
                <ul className="st-cart-lines" aria-label="Peças na sacola">
                    {lines.map((line) => (
                        <CartLine
                            key={line.id}
                            line={line}
                            photo={linePhoto(line, products)}
                            tier={amounts.tier}
                            busy={busy}
                            onQuantity={change}
                            onRemove={remove}
                        />
                    ))}
                </ul>
            )}
        </StoreSheet>
    );
}
