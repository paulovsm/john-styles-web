import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
    ArrowOutward,
    ChatBubbleOutline,
    Checkroom,
    Close,
    Menu,
    PhotoCamera,
} from '@mui/icons-material';
import LanguageSelector from '../components/common/LanguageSelector';
import useDocumentMeta from '../hooks/useDocumentMeta';
import { useExperience } from '../experience/ExperienceContext';
import { listPublishedPosts } from '../services/api/blogService';
import {
    ORGANIZATION_ID,
    WEBSITE_ID,
    absoluteSiteUrl,
    organizationSchema,
    websiteSchema,
} from '../utils/seo';
import './UniversalLandingPage.css';

// Its own chunk, and never a reason for the landing page to fail.
const LandingPieces = lazy(() => import('../components/store/LandingPieces').catch(() => ({ default: () => null })));

const OCCASIONS = ['work', 'everyday', 'date', 'celebration', 'travel', 'wellbeing'];
const CAPABILITIES = [
    { id: 'wardrobe', Icon: Checkroom },
    { id: 'conversation', Icon: ChatBubbleOutline },
    { id: 'tryOn', Icon: PhotoCamera },
];

/** Holds the place of the three pieces while the store answers. */
const PIECES_PLACEHOLDER = (
    <ul className="universal-pieces" aria-hidden="true">
        {['a', 'b', 'c'].map((key) => (
            <li key={key}>
                <span className="universal-piece">
                    <span className="universal-piece-photo" />
                    <span className="universal-piece-text" />
                </span>
            </li>
        ))}
    </ul>
);

export default function UniversalLandingPage() {
    const { t, i18n } = useTranslation();
    const experience = useExperience();
    const [menuOpen, setMenuOpen] = useState(false);
    const [articles, setArticles] = useState([]);

    useEffect(() => {
        let active = true;
        listPublishedPosts({ featured: true, limit: 3 })
            .then((posts) => {
                if (active) setArticles(posts);
            })
            .catch(() => {
                if (active) setArticles([]);
            });
        return () => { active = false; };
    }, []);

    const language = i18n.resolvedLanguage || i18n.language || 'pt';
    const pageLanguage = language.startsWith('en') ? 'en' : language.startsWith('es') ? 'es' : 'pt-BR';
    const canonicalUrl = absoluteSiteUrl(experience.basename);
    const structuredData = {
        '@context': 'https://schema.org',
        '@graph': [
            organizationSchema(),
            websiteSchema(),
            {
                '@type': 'WebPage',
                '@id': `${canonicalUrl}#webpage`,
                url: canonicalUrl,
                name: t('experienceV2.meta.title'),
                description: t('experienceV2.meta.description'),
                isPartOf: { '@id': WEBSITE_ID },
                about: { '@id': ORGANIZATION_ID },
                primaryImageOfPage: {
                    '@type': 'ImageObject',
                    url: absoluteSiteUrl('/experience-v2/universal-hero-v2.webp'),
                },
                inLanguage: pageLanguage,
            },
        ],
    };

    useDocumentMeta({
        title: t('experienceV2.meta.title'),
        description: t('experienceV2.meta.description'),
        image: '/experience-v2/universal-hero-v2.webp',
        imageAlt: t('experienceV2.hero.imageAlt'),
        canonical: experience.basename,
        language: pageLanguage,
        author: 'Fleek Authority',
        structuredData,
    });

    const closeMenu = () => setMenuOpen(false);

    useEffect(() => {
        if (!menuOpen) return undefined;
        const onKeyDown = (event) => {
            if (event.key === 'Escape') setMenuOpen(false);
        };
        const onPointerDown = (event) => {
            if (!event.target.closest('.universal-nav, .universal-menu-button')) setMenuOpen(false);
        };
        document.addEventListener('keydown', onKeyDown);
        document.addEventListener('pointerdown', onPointerDown);
        return () => {
            document.removeEventListener('keydown', onKeyDown);
            document.removeEventListener('pointerdown', onPointerDown);
        };
    }, [menuOpen]);

    return (
        <div className="universal-landing theme-light" id="inicio">
            <header className="universal-header">
                <div className="universal-shell universal-nav">
                    <Link className="universal-brand" to="/" aria-label={t('common.homeLabel')}>
                        <img src="/FA_Icon_White.avif" alt="" />
                        <span>Fleek Authority</span>
                        {experience.isPreview && <small>{t('experienceV2.previewBadge')}</small>}
                    </Link>

                    <Link className="universal-store-link" to="/loja">{t('experienceV2.nav.store')}</Link>

                    <button
                        className="universal-menu-button"
                        type="button"
                        aria-label={menuOpen ? t('common.closeMainMenu') : t('common.openMainMenu')}
                        aria-expanded={menuOpen}
                        aria-controls="universal-navigation"
                        onClick={() => setMenuOpen((open) => !open)}
                    >
                        {menuOpen ? <Close /> : <Menu />}
                    </button>

                    <nav
                        id="universal-navigation"
                        className={`universal-nav-links${menuOpen ? ' is-open' : ''}`}
                        aria-label={t('experienceV2.nav.label')}
                    >
                        <a href="#como-funciona" onClick={closeMenu}>{t('experienceV2.nav.how')}</a>
                        <a href="#ocasioes" onClick={closeMenu}>{t('experienceV2.nav.occasions')}</a>
                        <a href="#solucoes" onClick={closeMenu}>{t('experienceV2.nav.solutions')}</a>
                        <a href="#conteudos" onClick={closeMenu}>{t('experienceV2.nav.blog')}</a>
                        <LanguageSelector />
                        <Link className="universal-nav-store" to="/loja" onClick={closeMenu}>
                            {t('experienceV2.nav.store')}
                        </Link>
                        <Link className="universal-nav-login" to="/login" onClick={closeMenu}>
                            {t('auth.login')}
                        </Link>
                    </nav>
                </div>
            </header>

            <main id="main-content" tabIndex={-1}>
                <section className="universal-hero" aria-labelledby="universal-hero-title">
                    <div className="universal-shell universal-hero-grid">
                        <div className="universal-hero-copy">
                            <span className="universal-kicker">{t('experienceV2.hero.kicker')}</span>
                            <h1 id="universal-hero-title">{t('experienceV2.hero.title')}</h1>
                            <p>{t('experienceV2.hero.description')}</p>
                            <div className="universal-hero-actions">
                                <Link className="universal-button universal-button--primary" to="/loja">
                                    {t('experienceV2.store.cta')} <ArrowOutward aria-hidden="true" />
                                </Link>
                                <Link className="universal-button universal-button--secondary" to="/login">
                                    {t('experienceV2.hero.cta')}
                                </Link>
                            </div>
                            <p className="universal-trust-line">{t('experienceV2.hero.trustLine')}</p>
                            {experience.isPreview && <p className="universal-pilot-note">{t('experienceV2.hero.pilotNote')}</p>}
                        </div>

                        <figure className="universal-hero-media">
                            <img
                                src="/experience-v2/universal-hero-v2.webp"
                                alt={t('experienceV2.hero.imageAlt')}
                                width="1120"
                                height="1400"
                                fetchPriority="high"
                            />
                            <figcaption className="universal-john-card">
                                <img
                                    src="/JohnStyles.jpg"
                                    alt={t('experienceV2.john.avatarAlt')}
                                    width="320"
                                    height="320"
                                />
                                <span>
                                    <strong>John Styles</strong>
                                    <small>{t('experienceV2.john.role')}</small>
                                    <p>{t('experienceV2.hero.imageCaption')}</p>
                                </span>
                            </figcaption>
                        </figure>
                    </div>
                </section>

                <section className="universal-store" aria-labelledby="universal-store-title">
                    <div className="universal-shell">
                        <header className="universal-section-heading">
                            <span className="universal-kicker">{t('experienceV2.store.kicker')}</span>
                            <h2 id="universal-store-title">{t('experienceV2.store.title')}</h2>
                            <p>{t('experienceV2.store.description')}</p>
                        </header>
                        <Suspense fallback={PIECES_PLACEHOLDER}>
                            <LandingPieces placeholder={PIECES_PLACEHOLDER} />
                        </Suspense>
                        <Link className="universal-button universal-button--ink" to="/loja">
                            {t('experienceV2.store.cta')} <ArrowOutward aria-hidden="true" />
                        </Link>
                    </div>
                </section>

                <section className="universal-principle" aria-label={t('experienceV2.principle.label')}>
                    <div className="universal-shell">
                        <p>{t('experienceV2.principle.text')}</p>
                    </div>
                </section>

                <section className="universal-how" id="como-funciona" aria-labelledby="universal-how-title">
                    <div className="universal-shell">
                        <header className="universal-section-heading">
                            <span className="universal-kicker">{t('experienceV2.how.kicker')}</span>
                            <h2 id="universal-how-title">{t('experienceV2.how.title')}</h2>
                            <p>{t('experienceV2.how.description')}</p>
                        </header>

                        <div className="universal-capability-grid">
                            {CAPABILITIES.map(({ id, Icon }, index) => (
                                <article key={id}>
                                    <div className="universal-capability-icon" aria-hidden="true">
                                        {React.createElement(Icon)}
                                    </div>
                                    <span>0{index + 1}</span>
                                    <h3>{t(`experienceV2.how.cards.${id}.title`)}</h3>
                                    <p>{t(`experienceV2.how.cards.${id}.description`)}</p>
                                </article>
                            ))}
                        </div>
                    </div>
                </section>

                <section className="universal-occasions" id="ocasioes" aria-labelledby="universal-occasions-title">
                    <div className="universal-shell universal-occasions-grid">
                        <div className="universal-occasions-media">
                            <img
                                src="/experience-v2/universal-occasions.webp"
                                alt={t('experienceV2.occasions.imageAlt')}
                                width="1536"
                                height="1024"
                                loading="lazy"
                            />
                        </div>
                        <div className="universal-occasions-copy">
                            <span className="universal-kicker">{t('experienceV2.occasions.kicker')}</span>
                            <h2 id="universal-occasions-title">{t('experienceV2.occasions.title')}</h2>
                            <p>{t('experienceV2.occasions.description')}</p>
                            <ul>
                                {OCCASIONS.map((occasion) => (
                                    <li key={occasion}>{t(`experienceV2.occasions.items.${occasion}`)}</li>
                                ))}
                            </ul>
                        </div>
                    </div>
                </section>

                <section className="universal-solutions" id="solucoes" aria-labelledby="universal-solutions-title">
                    <div className="universal-shell">
                        <header className="universal-section-heading">
                            <span className="universal-kicker">{t('experienceV2.solutions.kicker')}</span>
                            <h2 id="universal-solutions-title">{t('experienceV2.solutions.title')}</h2>
                            <p>{t('experienceV2.solutions.description')}</p>
                        </header>

                        <div className="universal-solution-grid">
                            <article>
                                <span>{t('experienceV2.solutions.liveBadge')}</span>
                                <h3>{t('experienceV2.solutions.store.title')}</h3>
                                <p>{t('experienceV2.solutions.store.description')}</p>
                                <Link to="/loja">
                                    {t('experienceV2.solutions.store.action')} <ArrowOutward aria-hidden="true" />
                                </Link>
                            </article>
                            <article>
                                <span>{t('experienceV2.solutions.conceptBadge')}</span>
                                <h3>{t('experienceV2.solutions.subscription.title')}</h3>
                                <p>{t('experienceV2.solutions.subscription.description')}</p>
                                <Link to="/assinatura">
                                    {t('experienceV2.solutions.subscription.action')} <ArrowOutward aria-hidden="true" />
                                </Link>
                            </article>
                        </div>
                    </div>
                </section>

                <section className="universal-journal" id="conteudos" aria-labelledby="universal-journal-title">
                    <div className="universal-shell">
                        <header className="universal-journal-heading">
                            <div>
                                <span className="universal-kicker">{t('experienceV2.journal.kicker')}</span>
                                <h2 id="universal-journal-title">{t('experienceV2.journal.title')}</h2>
                                <p>{t('experienceV2.journal.description')}</p>
                            </div>
                            <Link className="universal-journal-all" to="/blog">
                                {t('experienceV2.journal.all')} <ArrowOutward aria-hidden="true" />
                            </Link>
                        </header>

                        {articles.length ? (
                            <div className="universal-journal-grid">
                                {articles.map((article) => (
                                    <article className="universal-journal-card" key={article.id || article.slug}>
                                        <Link className="universal-journal-image" to={`/blog/${article.slug}`} aria-label={`${t('experienceV2.journal.read')}: ${article.title}`}>
                                            <img
                                                src={article.coverImage || '/og.jpg'}
                                                alt={article.coverAlt || ''}
                                                width="800"
                                                height="600"
                                                loading="lazy"
                                                onError={(event) => {
                                                    event.currentTarget.onerror = null;
                                                    event.currentTarget.src = '/og.jpg';
                                                }}
                                            />
                                        </Link>
                                        <div className="universal-journal-meta">
                                            <span>{article.category || t('experienceV2.journal.defaultCategory')}</span>
                                            {article.readTime ? <span>{article.readTime} min</span> : null}
                                        </div>
                                        <h3><Link to={`/blog/${article.slug}`}>{article.title}</Link></h3>
                                        <p>{article.excerpt}</p>
                                        <Link className="universal-journal-read" to={`/blog/${article.slug}`}>
                                            {t('experienceV2.journal.read')} <ArrowOutward aria-hidden="true" />
                                        </Link>
                                    </article>
                                ))}
                            </div>
                        ) : (
                            <div className="universal-journal-empty">
                                <p>{t('experienceV2.journal.empty')}</p>
                                <Link to="/blog">{t('experienceV2.journal.all')}</Link>
                            </div>
                        )}
                    </div>
                </section>

                <section className="universal-final-cta" aria-labelledby="universal-final-title">
                    <div className="universal-shell universal-final-inner">
                        <span className="universal-kicker">{t('experienceV2.final.kicker')}</span>
                        <h2 id="universal-final-title">{t('experienceV2.final.title')}</h2>
                        <p>{t('experienceV2.final.description')}</p>
                        <div className="universal-hero-actions">
                            <Link className="universal-button universal-button--primary" to="/login">
                                {t('experienceV2.final.cta')} <ArrowOutward aria-hidden="true" />
                            </Link>
                            <Link className="universal-button universal-button--secondary" to="/loja">
                                {t('experienceV2.store.cta')}
                            </Link>
                        </div>
                    </div>
                </section>
            </main>

            <footer className="universal-footer">
                <div className="universal-shell">
                    <div>
                        <strong>Fleek Authority</strong>
                        <p>{t('experienceV2.footer.tagline')}</p>
                    </div>
                    <div>
                        <Link to="/loja">{t('experienceV2.nav.store')}</Link>
                        <Link to="/privacy">{t('footer.privacy')}</Link>
                        <Link to="/blog">Blog</Link>
                        <Link to="/empresas">{t('experienceV2.nav.business')}</Link>
                        <Link to="/assinatura">{t('experienceV2.solutions.subscription.title')}</Link>
                        <small>© {new Date().getFullYear()} Fleek Authority</small>
                    </div>
                </div>
            </footer>
        </div>
    );
}
