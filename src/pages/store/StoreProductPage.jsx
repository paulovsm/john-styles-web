import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import ProductGallery from '../../components/store/ProductGallery';
import ProductCard from '../../components/store/ProductCard';
import ShippingEstimator from '../../components/store/ShippingEstimator';
import SizeAdvisor from '../../components/store/SizeAdvisor';
import StoreFaq from '../../components/store/StoreFaq';
import TierPrices from '../../components/store/TierPrices';
import TryOnEntry from '../../components/store/TryOnEntry';
import VariantPicker from '../../components/store/VariantPicker';
import { StoreError } from '../../components/store/StoreStatus';
import useDocumentMeta from '../../hooks/useDocumentMeta';
import { findVariant, galleryFor } from '../../storefront/catalog';
import { DISCOUNT_COPY, PRODUCT_FAQ_IDS, STORE_PATH, TSHIRT_IDS, displayName, productKind, productUse } from '../../storefront/config';
import { costPerUse, formatPrice } from '../../storefront/format';
import { readChoice, withChoice } from '../../storefront/links';
import { scrollToMiddle, useFocusOnArrival } from '../../storefront/navigation';
import { missingProductMeta, productPageMeta, storeUnavailableMeta } from '../../storefront/seo';
import { useStoreCart } from '../../storefront/StoreCartContext';
import { useStoreProduct, useStoreProducts } from '../../storefront/useCatalog';

/** Shows a compact add-to-bag bar on phones once the main button scrolls away. */
function useOffscreen(ref) {
    const [offscreen, setOffscreen] = useState(false);
    useEffect(() => {
        const element = ref.current;
        if (!element || typeof IntersectionObserver === 'undefined') return undefined;
        // The sticky header covers the top: a button under it is already out of reach.
        const headerHeight = parseInt(getComputedStyle(element).getPropertyValue('--st-header-h'), 10) || 0;
        const observer = new IntersectionObserver(([entry]) => {
            // Only "scrolled past" counts — not "not reached yet".
            setOffscreen(!entry.isIntersecting && entry.boundingClientRect.top < headerHeight);
        }, { rootMargin: `-${headerHeight}px 0px 0px 0px` });
        observer.observe(element);
        return () => observer.disconnect();
    }, [ref]);
    return offscreen;
}

const sentence = (parts, separator) => parts.filter(Boolean).join(separator);

function ProductDetail({ product, related }) {
    const [params, setParams] = useSearchParams();
    const { state: historyState } = useLocation();
    const [choice, setChoice] = useState(() => readChoice(product, params));
    const [sizeError, setSizeError] = useState('');
    const [failure, setFailure] = useState('');
    const [adding, setAdding] = useState(false);
    const { addItems, busy } = useStoreCart();
    const titleRef = useRef(null);
    const addRef = useRef(null);
    const pickerRef = useRef(null);
    const showStickyBar = useOffscreen(addRef);
    useFocusOnArrival(() => titleRef.current);

    const { color, size, message } = choice;
    const variant = findVariant(product, color, size);
    const gallery = useMemo(() => galleryFor(product, color), [product, color]);
    const name = displayName(product);
    const price = variant?.price ?? product.priceMin;
    const compareAt = variant?.compareAtPrice ?? null;
    const perUse = costPerUse(price);
    const specs = [['Tipo', productKind(product)], ['Composição', product.composition]].filter(([, value]) => value);
    // Shipping is quoted per piece: before a size is chosen, the first one in stock in the color answers.
    const quoted = variant?.available ? variant : product.variants.find((entry) => entry.color === color && entry.available);

    /** The choice also goes to the address, so reloading, sharing or coming back finds the same piece. */
    const choose = (nextColor, nextSize, note = '') => {
        setChoice({ color: nextColor, size: nextSize, message: note });
        setSizeError('');
        setFailure('');
        setParams(
            (current) => withChoice(current, product, { color: nextColor, size: nextSize }),
            { replace: true, state: historyState, preventScrollReset: true },
        );
    };

    const chooseColor = (nextColor) => {
        // Keep the size when it exists in the new color; otherwise clear it so nobody buys by accident.
        if (!size || findVariant(product, nextColor, size)?.available) {
            choose(nextColor, size);
            return;
        }
        choose(nextColor, null, `Em ${nextColor.toLowerCase()}, o tamanho ${size} está esgotado. Escolha outro.`);
    };

    const add = async () => {
        if (busy) return;
        setFailure('');
        if (!variant?.available) {
            setSizeError('Escolha um tamanho para adicionar.');
            // The sticky bar can be tapped far below the sizes: bring them into view.
            scrollToMiddle(pickerRef.current);
            pickerRef.current?.querySelector('.st-choice--size:not(:disabled)')?.focus({ preventScroll: true });
            return;
        }
        setAdding(true);
        const result = await addItems(
            [{ productId: product.id, variantId: variant.id, quantity: 1, stock: variant.stock }],
            { label: sentence([name, color, size], ', ') },
        );
        setAdding(false);
        if (result.status === 'already') setFailure('Você já tem na sacola todas as unidades disponíveis deste tamanho.');
        if (result.status === 'failed') setFailure(`Não conseguimos adicionar. ${result.message}`);
    };

    const needsSize = product.sizes.length > 0 && !size;
    const addLabel = size ? `Adicionar tamanho ${size} à sacola` : 'Adicionar à sacola';
    const buttonText = (ready) => {
        if (adding) return 'Adicionando…';
        return needsSize ? 'Escolha o tamanho' : ready;
    };

    return (
        <>
            <nav className="st-breadcrumb st-shell" aria-label="Você está em">
                <ol>
                    <li><Link to={STORE_PATH}>Loja</Link></li>
                    <li aria-current="page">{name}</li>
                </ol>
            </nav>

            <div className="st-product st-shell">
                <div className="st-product__media">
                    <ProductGallery images={gallery} product={product} name={name} />
                </div>

                <div className="st-product__info">
                    <h1 ref={titleRef} tabIndex={-1} className="st-product__title">{name}</h1>
                    <p className="st-product__price">
                        {compareAt && <s aria-label={`De ${formatPrice(compareAt)}`}>{formatPrice(compareAt)}</s>}
                        <span>{formatPrice(price)}</span>
                    </p>
                    {product.available && (
                        <section className="st-product__tiers" aria-labelledby="desconto-titulo">
                            <h2 id="desconto-titulo">{DISCOUNT_COPY.title}</h2>
                            <TierPrices min={price} />
                            <p>{DISCOUNT_COPY.combine} {DISCOUNT_COPY.where}</p>
                        </section>
                    )}
                    {productUse(product) && <p className="st-product__use">{productUse(product)}</p>}
                    {TSHIRT_IDS.includes(product.id) && (
                        <p className="st-product__compare">
                            <Link to={`${STORE_PATH}#qual-escolher`}>Em dúvida entre as duas camisetas? Compare</Link>
                        </p>
                    )}

                    {product.available ? (
                        <>
                            <div ref={pickerRef}>
                                <VariantPicker
                                    product={product}
                                    color={color}
                                    size={size}
                                    onColor={chooseColor}
                                    onSize={(nextSize) => choose(color, nextSize)}
                                    sizeError={sizeError}
                                    message={message}
                                />
                            </div>
                            <SizeAdvisor
                                product={product}
                                color={color}
                                onPick={(nextSize) => choose(color, nextSize)}
                                onPickVariant={choose}
                                onUnavailable={() => { if (size) choose(color, null); }}
                            />
                        </>
                    ) : (
                        <p className="st-soldout" role="status">Esta peça está esgotada em todas as cores e tamanhos.</p>
                    )}

                    <button
                        ref={addRef}
                        type="button"
                        className="st-btn st-btn--primary st-btn--block st-product__add"
                        onClick={add}
                        disabled={!product.available}
                        aria-disabled={busy || undefined}
                    >
                        {product.available ? buttonText(addLabel) : 'Esgotado'}
                    </button>
                    {failure && !showStickyBar && <p className="st-field-error" role="alert">{failure}</p>}

                    {quoted && <ShippingEstimator variant={quoted} />}

                    {perUse && (
                        <p className="st-cost">
                            <strong>{formatPrice(perUse.value)} por uso</strong> vestindo uma vez por semana durante um ano.
                        </p>
                    )}

                    <TryOnEntry product={product} color={color} size={size} />

                    {(product.description.length > 0 || specs.length > 0) && (
                        <section className="st-product__section" aria-labelledby="descricao-titulo">
                            <h2 id="descricao-titulo" className="st-product__subtitle">Sobre a peça</h2>
                            {product.descriptionTitle && <h3 className="st-product__lead">{product.descriptionTitle}</h3>}
                            {product.description.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                            {specs.length > 0 && (
                                <dl className="st-specs">
                                    {specs.map(([label, value]) => (
                                        <div key={label} className="st-specs__row">
                                            <dt>{label}</dt>
                                            <dd>{value}</dd>
                                        </div>
                                    ))}
                                </dl>
                            )}
                        </section>
                    )}

                    <section className="st-product__section" aria-labelledby="faq-produto-titulo">
                        <h2 id="faq-produto-titulo" className="st-product__subtitle">Antes de comprar</h2>
                        <StoreFaq ids={PRODUCT_FAQ_IDS} />
                    </section>
                </div>
            </div>

            {related.length > 0 && (
                <section className="st-section st-shell" aria-labelledby="semana-relacionada">
                    <h2 id="semana-relacionada" className="st-section__title">Complete a semana</h2>
                    <div className="st-grid st-grid--two">
                        {related.map((entry) => (
                            <ProductCard key={entry.id} product={entry} compact sizes="(min-width: 980px) 380px, 46vw" />
                        ))}
                    </div>
                    <p className="st-section__more">
                        <Link to={`${STORE_PATH}#semana`} state={{ size }}>Montar a semana inteira no seu tamanho</Link>
                    </p>
                </section>
            )}

            {product.available && showStickyBar && (
                <div className="st-sticky-buy">
                    {failure && <p className="st-field-error" role="alert">{failure}</p>}
                    <div className="st-sticky-buy__info">
                        <span className="st-sticky-buy__name">{name}</span>
                        <span>{sentence([formatPrice(price), color, size], ' · ')}</span>
                    </div>
                    <button
                        type="button"
                        className="st-btn st-btn--primary"
                        onClick={add}
                        aria-label={needsSize || adding ? undefined : addLabel}
                        aria-disabled={busy || undefined}
                    >
                        {buttonText('Adicionar')}
                    </button>
                </div>
            )}
        </>
    );
}

/** The page has no piece to show: says why, with the title focused for whoever came by a link. */
function ProductProblem({ title, children }) {
    const titleRef = useRef(null);
    useFocusOnArrival(() => titleRef.current);
    return (
        <div className="st-shell st-section st-problem">
            <h1 ref={titleRef} tabIndex={-1} className="st-product__title">{title}</h1>
            {children}
        </div>
    );
}

/** The same three answers the server gives for this address (api/store-page.js). */
function metaFor(state, handle) {
    if (state.status === 'ready') return productPageMeta(state.data);
    if (state.code === 'NOT_FOUND') return missingProductMeta(handle);
    return storeUnavailableMeta(handle);
}

export default function StoreProductPage() {
    const { handle } = useParams();
    const state = useStoreProduct(handle);
    const catalog = useStoreProducts();

    useDocumentMeta({ ...metaFor(state, handle), pending: state.status === 'loading', author: 'Fleek Authority' });

    const related = catalog.status === 'ready' && state.status === 'ready'
        ? catalog.data.filter((entry) => entry.id !== state.data.id && entry.available).slice(0, 2)
        : [];

    return (
        <main id="main-content" tabIndex={-1} className="st-main st-main--product">
            {state.status === 'loading' && (
                <div className="st-shell st-product-loading" role="status">
                    <span className="st-sr-only">Carregando a peça…</span>
                    <div className="st-photo st-photo--large st-skeleton" aria-hidden="true" />
                </div>
            )}
            {state.status === 'error' && state.code === 'NOT_FOUND' && (
                <ProductProblem title="Peça não encontrada">
                    <p className="st-muted">Ela pode ter saído da loja. As peças disponíveis estão na página inicial.</p>
                    <Link className="st-btn st-btn--primary" to={STORE_PATH}>Ver as peças</Link>
                </ProductProblem>
            )}
            {state.status === 'error' && state.code !== 'NOT_FOUND' && (
                <ProductProblem title="Loja indisponível">
                    <StoreError title="Não conseguimos carregar esta peça agora." onRetry={state.retry} />
                </ProductProblem>
            )}
            {state.status === 'ready' && <ProductDetail key={state.data.id} product={state.data} related={related} />}
        </main>
    );
}
