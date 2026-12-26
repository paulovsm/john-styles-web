import React, { useEffect } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { ShoppingBagOutlined } from '@mui/icons-material';
import CartDrawer from '../../components/store/CartDrawer';
import { useExperience } from '../../experience/ExperienceContext';
import { StoreCartProvider, useStoreCart } from '../../storefront/StoreCartContext';
import { STORE_CONTACT_EMAIL, STORE_LEGAL, STORE_NAME, STORE_PATH } from '../../storefront/config';
import { anchorTarget, useBagInAddress } from '../../storefront/navigation';
import { useReplaceServerText } from '../../storefront/serverText';
import './Store.css';

function StoreHeader() {
    const { count, open } = useStoreCart();
    return (
        <header className="st-header">
            <div className="st-shell st-header__inner">
                <Link to={STORE_PATH} className="st-brand" aria-label={`${STORE_NAME} — início da loja`}>
                    <img src="/FA_Icon_White.avif" alt="" width="32" height="32" />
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
                    <span className="st-bag-btn__label" aria-hidden="true">Sacola</span>{' '}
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
                <address className="st-footer__legal st-footer__seller">
                    <p>{STORE_LEGAL.name}</p>
                    <p>CNPJ {STORE_LEGAL.cnpj}</p>
                    <p>{STORE_LEGAL.address}</p>
                </address>
                <p className="st-footer__legal">
                    Pagamento, frete e checkout processados pela Nuvemshop.
                </p>
            </div>
        </footer>
    );
}

function ScrollToTopOnNavigate() {
    const { pathname, hash } = useLocation();
    useEffect(() => {
        const target = anchorTarget(hash);
        if (target) target.scrollIntoView();
        else window.scrollTo(0, 0);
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
    useReplaceServerText();
    useRestoreRobotsOnLeave();
    return (
        <StoreCartProvider panel={useBagInAddress()}>
            <div className="store theme-light">
                <StoreHeader />
                <ScrollToTopOnNavigate />
                <Outlet />
                <StoreFooter />
                <CartDrawer />
            </div>
        </StoreCartProvider>
    );
}
