import React, { useEffect } from 'react';
import { Link, Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { ShoppingBagOutlined } from '@mui/icons-material';
import CartDrawer from '../../components/store/CartDrawer';
import { useExperience } from '../../experience/ExperienceContext';
import { StoreCartProvider, useStoreCart } from '../../storefront/StoreCartContext';
import { STORE_CONTACT_EMAIL, STORE_NAME, STORE_PATH } from '../../storefront/config';
import './Store.css';

function StoreHeader() {
    const { count, open } = useStoreCart();
    return (
        <header className="st-header">
            <div className="st-shell st-header__inner">
                <Link to={STORE_PATH} className="st-brand" aria-label={`${STORE_NAME} — início da loja`}>
                    <img src="/FA_Icon_White.avif" alt="" width="28" height="28" />
                    <span>{STORE_NAME}</span>
                </Link>
                <button
                    type="button"
                    className="st-bag-btn"
                    onClick={open}
                    aria-haspopup="dialog"
                    aria-label={count > 0 ? `Abrir sacola, ${count} ${count === 1 ? 'peça' : 'peças'}` : 'Abrir sacola, vazia'}
                >
                    <ShoppingBagOutlined aria-hidden="true" />
                    <span className="st-bag-btn__label" aria-hidden="true">Sacola</span>
                    {count > 0 && <span className="st-bag-btn__count" aria-hidden="true">{count}</span>}
                </button>
            </div>
        </header>
    );
}

function StoreFooter() {
    return (
        <footer className="st-footer">
            <div className="st-shell st-footer__inner">
                <div>
                    <p className="st-footer__brand">{STORE_NAME}</p>
                    <p className="st-muted">Básicos profissionais masculinos.</p>
                </div>
                <nav aria-label="Rodapé da loja" className="st-footer__links">
                    <a href={`mailto:${STORE_CONTACT_EMAIL}`}>{STORE_CONTACT_EMAIL}</a>
                    <Link to="/">John Styles</Link>
                    <Link to="/privacy">Privacidade</Link>
                </nav>
                <p className="st-footer__legal">
                    Pagamento, frete e checkout processados pela Nuvemshop.
                </p>
            </div>
        </footer>
    );
}

/** Announces cart outcomes to screen readers without moving focus. */
function CartAnnouncer() {
    const { announcement } = useStoreCart();
    return <p className="st-sr-only" role="status" aria-live="polite">{announcement}</p>;
}

/** `?sacola=1` opens the bag on arrival (shareable "continue your purchase" link). */
function OpenCartFromQuery() {
    const [params, setParams] = useSearchParams();
    const { open } = useStoreCart();
    useEffect(() => {
        if (params.get('sacola') !== '1') return;
        open();
        const next = new URLSearchParams(params);
        next.delete('sacola');
        setParams(next, { replace: true });
    }, [open, params, setParams]);
    return null;
}

function ScrollToTopOnNavigate() {
    const { pathname, hash } = useLocation();
    useEffect(() => {
        if (hash) {
            const target = document.getElementById(decodeURIComponent(hash.slice(1)));
            if (target) {
                target.scrollIntoView();
                return;
            }
        }
        window.scrollTo(0, 0);
    }, [pathname, hash]);
    return null;
}

/**
 * Store pages set `noindex` while STORE_INDEXABLE is off. useDocumentMeta never
 * resets robots, so leaving the store client-side would carry the store's
 * value into the app. On the way out, put back the app's own policy: the
 * site-wide default from index.html, or the pilot's noindex. (Reading the
 * "previous" value is not reliable: child pages' effects run first, and a
 * server-rendered store page already arrives with the store's robots.)
 */
function useRestoreRobotsOnLeave() {
    const { isPreview } = useExperience();
    useEffect(() => () => {
        let meta = document.head.querySelector('meta[name="robots"]');
        if (!meta) {
            meta = document.createElement('meta');
            meta.setAttribute('name', 'robots');
            document.head.appendChild(meta);
        }
        meta.setAttribute('content', isPreview ? 'noindex, nofollow' : 'index, follow');
    }, [isPreview]);
}

export default function StoreLayout() {
    useRestoreRobotsOnLeave();
    return (
        <StoreCartProvider>
            <div className="store">
                <StoreHeader />
                <ScrollToTopOnNavigate />
                <OpenCartFromQuery />
                <Outlet />
                <StoreFooter />
                <CartDrawer />
                <CartAnnouncer />
            </div>
        </StoreCartProvider>
    );
}
