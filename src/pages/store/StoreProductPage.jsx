import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import ProductGallery from '../../components/store/ProductGallery';
import ProductCard from '../../components/store/ProductCard';
import ShippingEstimator from '../../components/store/ShippingEstimator';
import SizeAdvisor from '../../components/store/SizeAdvisor';
import StoreFaq from '../../components/store/StoreFaq';
import TryOnEntry from '../../components/store/TryOnEntry';
import VariantPicker from '../../components/store/VariantPicker';
import { StoreError } from '../../components/store/StoreStatus';
import useDocumentMeta from '../../hooks/useDocumentMeta';
import { defaultSelection, findVariant, galleryFor } from '../../storefront/catalog';
import { remainingStock } from '../../storefront/cart';
import { STORE_PATH, displayName, productUse } from '../../storefront/config';
import { costPerUse, formatPrice } from '../../storefront/format';
import { STORE_ROBOTS, productPageMeta } from '../../storefront/seo';
import { useStoreCart } from '../../storefront/StoreCartContext';
import { useStoreProduct, useStoreProducts } from '../../storefront/useCatalog';

function initialSelection(product, variantParam) {
    const fromParam = product.variants.find((variant) => String(variant.id) === variantParam && variant.available);
    if (fromParam) return { color: fromParam.color, size: fromParam.size };
    return defaultSelection(product);
}

/** Shows a compact add-to-bag bar on phones once the main button scrolls away. */
function useOffscreen(ref) {
    const [offscreen, setOffscreen] = useState(false);
    useEffect(() => {
        const element = ref.current;
        if (!element || typeof IntersectionObserver === 'undefined') return undefined;
        // The sticky header covers the top 56 px: a button under it is already out of reach.
        const headerHeight = 56;
        const observer = new IntersectionObserver(([entry]) => {
            // Only "scrolled past" counts — not "not reached yet".
            setOffscreen(!entry.isIntersecting && entry.boundingClientRect.top < headerHeight);
        }, { rootMargin: `-${headerHeight}px 0px 0px 0px` });
        observer.observe(element);
        return () => observer.disconnect();
    }, [ref]);
    return offscreen;
}

function ProductDetail({ product, related }) {
    const [params] = useSearchParams();
    const [selection, setSelection] = useState(() => initialSelection(product, params.get('variante')));
    const [sizeError, setSizeError] = useState('');
    const { cart, addItems, busy } = useStoreCart();
    const addRef = useRef(null);
    const pickerRef = useRef(null);
    const showStickyBar = useOffscreen(addRef);

    const { color, size } = selection;
    const variant = findVariant(product, color, size);
    const gallery = useMemo(() => galleryFor(product, color), [product, color]);
    const name = displayName(product);
    const price = variant?.price ?? product.priceMin;
    const compareAt = variant?.compareAtPrice ?? null;
    const perUse = costPerUse(price);
    const left = remainingStock(variant, cart);

    const chooseColor = (nextColor) => {
        // Keep the size when it exists in the new color; otherwise clear it so nobody buys by accident.
        const keep = findVariant(product, nextColor, size)?.available;
        setSelection({ color: nextColor, size: keep ? size : null });
        setSizeError('');
    };

    const chooseSize = (nextSize) => {
        setSelection((current) => ({ ...current, size: nextSize }));
        setSizeError('');
    };

    const add = () => {
        const fail = (message) => {
            setSizeError(message);
            // The sticky bar can be tapped far below the picker: bring the problem into view.
            pickerRef.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
        };
        if (!variant || !variant.available) {
            fail('Escolha um tamanho disponível.');
            return;
        }
        if (left <= 0) {
            fail('Você já tem na sacola todas as unidades disponíveis deste tamanho.');
            return;
        }
        addItems([{ productId: product.id, variantId: variant.id, quantity: 1 }], { label: `${name} ${color} ${size}` });
    };

    const addLabel = !product.available ? 'Esgotado' : 'Adicionar à sacola';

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
                    <ProductGallery images={gallery} name={name} colorName={color} />
                </div>

                <div className="st-product__info">
                    <h1 className="st-product__title">{name}</h1>
                    {productUse(product) && <p className="st-product__use">{productUse(product)}</p>}
                    <p className="st-product__price">
                        {compareAt && <s aria-label={`De ${formatPrice(compareAt)}`}>{formatPrice(compareAt)}</s>}
                        <span>{formatPrice(price)}</span>
                    </p>

                    {product.available ? (
                        <div ref={pickerRef}>
                        <VariantPicker
                            product={product}
                            color={color}
                            size={size}
                            onColor={chooseColor}
                            onSize={chooseSize}
                            sizeError={sizeError}
                        />
                        </div>
                    ) : (
                        <p className="st-soldout" role="status">Esta peça está esgotada em todas as cores e tamanhos.</p>
                    )}

                    {product.available && (
                        <SizeAdvisor
                            product={product}
                            color={color}
                            onPick={chooseSize}
                            onPickVariant={(nextColor, nextSize) => {
                                setSelection({ color: nextColor, size: nextSize });
                                setSizeError('');
                            }}
                        />
                    )}

                    <button
                        ref={addRef}
                        type="button"
                        className="st-btn st-btn--primary st-btn--block st-product__add"
                        onClick={add}
                        disabled={!product.available || busy}
                    >
                        {addLabel}
                    </button>

                    {product.available && <ShippingEstimator variant={variant?.available ? variant : null} />}

                    {perUse && (
                        <p className="st-cost">
                            <strong>{formatPrice(perUse.value)} por uso</strong> vestindo uma vez por semana durante um ano.
                        </p>
                    )}

                    <TryOnEntry productName={name} />

                    {(product.description.length > 0 || product.composition) && (
                        <section className="st-product__section" aria-labelledby="descricao-titulo">
                            <h2 id="descricao-titulo" className="st-product__subtitle">Sobre a peça</h2>
                            {product.description.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                            {product.composition && (
                                <dl className="st-specs">
                                    <div className="st-specs__row">
                                        <dt>Composição</dt>
                                        <dd>{product.composition}</dd>
                                    </div>
                                </dl>
                            )}
                        </section>
                    )}

                    <section className="st-product__section" aria-labelledby="faq-produto-titulo">
                        <h2 id="faq-produto-titulo" className="st-product__subtitle">Antes de comprar</h2>
                        <StoreFaq ids={['troca', 'prazo', 'cuidados']} />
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
                        <Link to={`${STORE_PATH}#semana`}>Montar a semana inteira no seu tamanho</Link>
                    </p>
                </section>
            )}

            {product.available && showStickyBar && (
                <div className="st-sticky-buy">
                    <div className="st-sticky-buy__info">
                        <span className="st-sticky-buy__name">{name}</span>
                        <span>{[color, size].filter(Boolean).join(' · ')} · {formatPrice(price)}</span>
                    </div>
                    <button type="button" className="st-btn st-btn--primary" onClick={add} disabled={busy}>
                        Adicionar
                    </button>
                </div>
            )}
        </>
    );
}

export default function StoreProductPage() {
    const { handle } = useParams();
    const state = useStoreProduct(handle);
    const catalog = useStoreProducts();

    // One meta owner per page. While loading or failing: no price, same robots policy.
    useDocumentMeta(state.status === 'ready'
        ? { ...productPageMeta(state.data), language: 'pt-BR', author: 'Fleek Authority' }
        : {
            title: 'Loja Fleek Authority',
            robots: STORE_ROBOTS,
            canonical: `${STORE_PATH}/${handle}`,
            language: 'pt-BR',
        });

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
                <div className="st-shell st-section">
                    <h1 className="st-product__title">Peça não encontrada</h1>
                    <p className="st-muted">Ela pode ter saído da loja. As peças disponíveis estão na página inicial.</p>
                    <Link className="st-btn st-btn--primary" to={STORE_PATH}>Ver as peças</Link>
                </div>
            )}
            {state.status === 'error' && state.code !== 'NOT_FOUND' && (
                <div className="st-shell st-section">
                    <h1 className="st-product__title">Loja indisponível</h1>
                    <StoreError title="Não conseguimos carregar esta peça agora." onRetry={state.retry} />
                </div>
            )}
            {state.status === 'ready' && <ProductDetail key={state.data.id} product={state.data} related={related} />}
        </main>
    );
}
