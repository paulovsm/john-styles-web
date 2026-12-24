import React, { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import ProductCard from '../../components/store/ProductCard';
import FabricGuide from '../../components/store/FabricGuide';
import StoreFaq from '../../components/store/StoreFaq';
import WeekBuilder from '../../components/store/WeekBuilder';
import JohnSignature from '../../components/common/JohnSignature';
import { ShowcaseSkeleton, StoreError } from '../../components/store/StoreStatus';
import useDocumentMeta from '../../hooks/useDocumentMeta';
import { TRUST_POINTS } from '../../storefront/config';
import { anchorTarget, useFocusOnArrival } from '../../storefront/navigation';
import { storeHomeMeta } from '../../storefront/seo';
import { useStoreProducts } from '../../storefront/useCatalog';

/**
 * /loja — one page, in the order the shopper asks: what is this, what do you
 * sell, is it safe, which one, how many, and then what. See
 * docs/loja-headless-prototipo.md §4.2.
 */
export default function StoreHomePage() {
    const catalog = useStoreProducts();
    const { hash, state: historyState } = useLocation();
    const titleRef = useRef(null);
    const products = catalog.status === 'ready' ? catalog.data : [];
    const purchasable = products.filter((product) => product.available);

    // Sections such as #semana only exist once the catalog arrives, so a deep
    // link (e.g. "Montar a semana" on a product page) scrolls after that.
    useEffect(() => {
        if (catalog.status === 'ready') anchorTarget(hash)?.scrollIntoView();
    }, [catalog.status, hash]);
    useFocusOnArrival(
        () => (hash ? anchorTarget(hash)?.querySelector('h2') : titleRef.current),
        !hash || catalog.status === 'ready',
    );

    useDocumentMeta({ ...storeHomeMeta(products), language: 'pt-BR', author: 'Fleek Authority' });

    return (
        <main id="main-content" tabIndex={-1} className="st-main">
            <section className="st-hero st-shell" aria-labelledby="loja-titulo">
                <p className="st-eyebrow">Loja Fleek Authority</p>
                <h1 ref={titleRef} tabIndex={-1} id="loja-titulo" className="st-hero__title">Básicos que resolvem a semana de trabalho</h1>
                <p className="st-hero__lead">
                    Camisetas e polo masculinas para o escritório, a reunião e o caminho entre os dois.
                    Escolha a peça, acerte o tamanho e monte a semana.
                </p>
                <a className="st-btn st-btn--primary st-hero__cta" href="#pecas">Ver as peças</a>
            </section>

            <section id="pecas" className="st-section st-shell" aria-labelledby="pecas-titulo">
                <h2 id="pecas-titulo" tabIndex={-1} className="st-section__title">As peças</h2>
                {catalog.status === 'loading' && (
                    <>
                        <p className="st-sr-only" role="status">Carregando as peças…</p>
                        <ShowcaseSkeleton />
                    </>
                )}
                {catalog.status === 'error' && <StoreError onRetry={catalog.retry} />}
                {catalog.status === 'ready' && products.length === 0 && (
                    <StoreError title="Nenhuma peça publicada no momento.">
                        As peças voltam a aparecer aqui assim que forem publicadas na loja.
                    </StoreError>
                )}
                {products.length > 0 && (
                    <div className="st-grid">
                        {products.map((product, index) => (
                            <ProductCard key={product.id} product={product} eager={index === 0} />
                        ))}
                    </div>
                )}
            </section>

            <section className="st-trust st-shell" aria-label="Compra segura">
                <ul className="st-trust__list">
                    {TRUST_POINTS.map((point) => (
                        <li key={point.id}>
                            <strong>{point.title}</strong>
                            <span>{point.text}</span>
                        </li>
                    ))}
                </ul>
            </section>

            {products.length > 1 && (
                <section id="qual-escolher" className="st-section st-shell" aria-labelledby="escolher-titulo">
                    <h2 id="escolher-titulo" tabIndex={-1} className="st-section__title">Qual escolher</h2>
                    <p className="st-section__lead">Comece pela situação, não pelo tecido.</p>
                    <FabricGuide products={products} />
                </section>
            )}

            {purchasable.length > 0 && (
                <section id="semana" className="st-section st-shell" aria-labelledby="semana-titulo">
                    <h2 id="semana-titulo" tabIndex={-1} className="st-section__title">Monte sua semana</h2>
                    <p className="st-section__lead">
                        Diga seu tamanho e montamos a semana só com o que está em estoque nele, variando peça e cor.
                    </p>
                    <div className="st-panel">
                        <WeekBuilder products={purchasable} initialSize={historyState?.size} />
                    </div>
                </section>
            )}

            <section id="john-styles" className="st-section st-shell" aria-labelledby="john-titulo">
                <div className="st-john">
                    <JohnSignature compact />
                    <div>
                        <p className="st-eyebrow">Depois que a peça chega</p>
                        <h2 id="john-titulo" tabIndex={-1} className="st-section__title">John Styles combina a peça nova com o que você já tem</h2>
                        <p className="st-section__lead">
                            John Styles é o stylist digital da Fleek, com inteligência artificial. Ele guarda seu
                            guarda-roupa, sugere o look do dia pela agenda e pelo clima e mostra a combinação em você.
                        </p>
                        <Link className="st-btn st-btn--outline" to="/">Conhecer o John Styles</Link>
                    </div>
                </div>
            </section>

            <section id="duvidas" className="st-section st-shell" aria-labelledby="faq-titulo">
                <h2 id="faq-titulo" tabIndex={-1} className="st-section__title">Dúvidas</h2>
                <StoreFaq />
            </section>
        </main>
    );
}
