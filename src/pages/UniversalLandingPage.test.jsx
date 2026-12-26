import React from 'react';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import UniversalLandingPage from './UniversalLandingPage';
import { ExperienceProvider } from '../experience/ExperienceContext';
import { createFakeStorefront } from '../storefront/__fixtures__/fakeStorefront';
import { clearCatalogCache } from '../storefront/storeApi';

let shop;

beforeEach(() => {
    clearCatalogCache();
    shop = createFakeStorefront();
    vi.stubGlobal('fetch', shop.fetch);
});

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    window.history.replaceState({}, '', '/');
    document.head.querySelector('meta[name="robots"]')?.remove();
});

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key) => key,
        i18n: { language: 'pt', changeLanguage: vi.fn() },
    }),
}));

vi.mock('../components/common/LanguageSelector', () => ({
    default: () => <span>language-selector</span>,
}));

vi.mock('../services/api/blogService', () => ({
    listPublishedPosts: vi.fn(() => new Promise(() => {})),
}));

describe('UniversalLandingPage', () => {
    it('presents the universal positioning and transparent service status', () => {
        render(
            <MemoryRouter>
                <UniversalLandingPage />
            </MemoryRouter>,
        );

        expect(screen.getByRole('heading', { name: 'experienceV2.hero.title' })).toBeInTheDocument();
        expect(screen.getByText('experienceV2.john.role')).toBeInTheDocument();
        expect(screen.getByAltText('experienceV2.john.avatarAlt')).toBeInTheDocument();
        // Only the subscription is still a concept; the store sells.
        expect(screen.getAllByText('experienceV2.solutions.conceptBadge')).toHaveLength(1);
        expect(screen.getByText('experienceV2.solutions.liveBadge')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: /experienceV2.hero.cta/ })).toHaveAttribute('href', '/login');
        expect(screen.getByRole('heading', { name: 'experienceV2.journal.title' })).toBeInTheDocument();
    });

    it.each([
        ['/', '/', false],
        ['/teste-novo-app', '/teste-novo-app', true],
    ])('preserves links and indexing for %s', (path, basename, preview) => {
        window.history.replaceState({}, '', path);
        const robots = document.createElement('meta');
        robots.name = 'robots';
        robots.content = 'index, follow';
        document.head.appendChild(robots);
        render(<ExperienceProvider><MemoryRouter basename={basename} initialEntries={[path]}>
            <UniversalLandingPage />
        </MemoryRouter></ExperienceProvider>);
        expect(robots.content).toBe(preview ? 'noindex, nofollow' : 'index, follow');
        expect(document.querySelector('link[rel="canonical"]').getAttribute('href')).toBe(`${window.location.origin}${path}`);
        expect(Boolean(screen.queryByText('experienceV2.previewBadge'))).toBe(preview);
        expect(screen.getByRole('link', { name: /experienceV2.hero.cta/ })).toHaveAttribute('href', preview ? `${path}/login` : '/login');
        expect(screen.getByRole('link', { name: 'Blog' })).toHaveAttribute('href', preview ? `${path}/blog` : '/blog');
    });

    describe('ways into the store', () => {
        const open = () => render(<MemoryRouter><UniversalLandingPage /></MemoryRouter>);
        const siteHeader = () => document.querySelector('.universal-header');
        const storeBlock = () => screen.getByRole('region', { name: 'experienceV2.store.title' });

        it('offers the store in the header, first in the hero and again along the page', () => {
            open();
            within(siteHeader()).getAllByRole('link', { name: 'experienceV2.nav.store' })
                .forEach((link) => expect(link).toHaveAttribute('href', '/loja'));

            const hero = screen.getByRole('region', { name: 'experienceV2.hero.title' });
            expect(within(hero).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/loja', '/login']);

            const closing = screen.getByRole('region', { name: 'experienceV2.final.title' });
            [storeBlock(), closing].forEach((area) => {
                expect(within(area).getByRole('link', { name: 'experienceV2.store.cta' })).toHaveAttribute('href', '/loja');
            });
            expect(within(screen.getByRole('contentinfo')).getByRole('link', { name: 'experienceV2.nav.store' })).toHaveAttribute('href', '/loja');
        });

        it('keeps the store outside the mobile menu, so it never needs a second tap', () => {
            open();
            const menu = screen.getByRole('navigation', { name: 'experienceV2.nav.label' });
            const outside = within(siteHeader()).getAllByRole('link', { name: 'experienceV2.nav.store' })
                .filter((link) => !menu.contains(link));
            expect(outside).toHaveLength(1);
        });

        it('shows the pieces on sale with the price the store answers', async () => {
            open();
            const modal = await within(storeBlock()).findByRole('link', { name: /Camiseta Tech Modal/ });
            expect(modal).toHaveAttribute('href', '/loja/camiseta-tech-modal-trabalho');
            expect(modal).toHaveTextContent(/R\$\s169,90/);
            expect(within(storeBlock()).getAllByRole('heading', { level: 3 }).map((title) => title.textContent))
                .toEqual(['Camiseta Algodão Egípcio', 'Camiseta Tech Modal', 'Polo Piquet Pima Lisa']);
        });

        it('shows no piece and no price when the store does not answer, and keeps the way in', async () => {
            shop.setCatalogDown(true);
            open();
            await waitFor(() => expect(storeBlock().querySelector('.universal-pieces')).toBeNull());
            expect(storeBlock()).not.toHaveTextContent('R$');
            expect(within(storeBlock()).getAllByRole('link')).toHaveLength(1);
        });
    });

    describe('mobile menu dismissal', () => {
        const openMenu = () => {
            render(
                <MemoryRouter>
                    <UniversalLandingPage />
                </MemoryRouter>,
            );
            const toggle = screen.getByRole('button', { name: 'common.openMainMenu' });
            fireEvent.click(toggle);
            return screen.getByRole('navigation', { name: 'experienceV2.nav.label' });
        };

        it('closes on Escape', () => {
            const nav = openMenu();
            expect(nav.className).toContain('is-open');

            fireEvent.keyDown(document, { key: 'Escape' });

            expect(nav.className).not.toContain('is-open');
        });

        it('closes when pointing outside the header', () => {
            const nav = openMenu();

            fireEvent.pointerDown(screen.getByRole('main'));

            expect(nav.className).not.toContain('is-open');
        });

        it('stays open while interacting inside the menu', () => {
            const nav = openMenu();

            fireEvent.pointerDown(screen.getByText('language-selector'));

            expect(nav.className).toContain('is-open');
        });
    });
});
