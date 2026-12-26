import React, { useSyncExternalStore } from 'react';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import pt from '../i18n/locales/pt.json';

/**
 * The whole way from a product page to an image of the person wearing that
 * piece, with the real pages and router. Only the account, the wardrobe and
 * the image model are faked.
 */

const app = vi.hoisted(() => {
    const listeners = new Set();
    return {
        state: null,
        set(changes) {
            app.state = { ...app.state, ...changes };
            listeners.forEach((listener) => listener());
        },
        subscribe(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
        generateImage: vi.fn(),
        getOutfits: vi.fn(),
        recordTryOnEvent: vi.fn(),
    };
});
const useApp = () => useSyncExternalStore(app.subscribe, () => app.state);

vi.mock('react-i18next', async () => {
    const texts = (await import('../i18n/locales/pt.json')).default;
    const t = (key, options) => {
        const text = key.split('.').reduce((node, part) => node?.[part], texts) ?? options?.defaultValue ?? options ?? key;
        return String(text).replace(/\{\{(\w+)\}\}/g, (_, name) => options?.[name] ?? '');
    };
    return { useTranslation: () => ({ t, i18n: { language: 'pt' } }) };
});
vi.mock('../contexts/AuthContext', () => ({
    useAuth: () => {
        const { user, needsEmailVerification } = useApp();
        return {
            currentUser: user,
            loading: false,
            needsEmailVerification,
            loginWithGoogle: async () => app.set({ user: { uid: 'u1', email: 'ana@example.com', displayName: 'Ana' } }),
            signUpWithEmail: async () => app.set({ user: { uid: 'u2', email: 'ana@example.com', displayName: 'Ana' }, needsEmailVerification: true }),
            refreshEmailVerification: async () => { app.set({ needsEmailVerification: false }); return true; },
            logout: async () => app.set({ user: null }),
        };
    },
}));
vi.mock('../contexts/UserProfileContext', () => ({
    useUserProfileContext: () => ({
        profile: useApp().profile,
        updateProfile: (changes) => app.set({ profile: { ...app.state.profile, ...changes } }),
        isLoadingProfile: false,
    }),
}));
vi.mock('../contexts/WardrobeContext', () => ({
    useWardrobeContext: () => ({ items: [{ id: 'w1', name: 'Camisa do guarda-roupa', category: 'tops' }], allItems: [] }),
}));
vi.mock('../contexts/ThemeContext', () => ({ useTheme: () => ({ theme: 'light', toggleTheme: () => {} }) }));
vi.mock('../contexts/ToastContext', () => ({ useToast: () => app.toast }));
vi.mock('../experience/ExperienceContext', () => ({ useExperience: () => ({ isUniversal: true, isPreview: false }) }));
vi.mock('../components/layout/MainLayout', () => ({ default: ({ children }) => <main>{children}</main> }));
vi.mock('../components/common/UsageCounter', () => ({ default: () => null }));
vi.mock('../components/common/ImageCropModal', () => ({
    default: ({ isOpen, onConfirm }) => (isOpen ? <button onClick={() => onConfirm(null)}>Usar foto inteira</button> : null),
}));
vi.mock('../services/api/geminiService', () => ({ geminiService: { generateImage: (...args) => app.generateImage(...args) } }));
vi.mock('../services/storage/firestoreService', () => ({
    firestoreService: { getOutfits: app.getOutfits, uploadModelPhoto: async () => 'https://fotos.test/nova.jpg' },
}));
vi.mock('../services/storage/lookHistoryService', () => ({ recordTryOnEvent: app.recordTryOnEvent }));
vi.mock('../utils/imageUtils', async () => ({
    ...await vi.importActual('../utils/imageUtils'),
    compressImage: async (file) => file,
    toCompressedDataUrl: async (src) => `comprimida:${src}`,
}));

import ProtectedRoute from '../components/common/ProtectedRoute';
import { clearCatalogCache } from '../storefront/storeApi';
import { createFakeStorefront } from '../storefront/__fixtures__/fakeStorefront';
import LoginPage from './LoginPage';
import OnboardingPage from './OnboardingPage';
import TryOnPage from './TryOnPage';
import VerifyEmailPage from './VerifyEmailPage';

const MODAL = 'camiseta-tech-modal-trabalho';
const CHOICE = `loja=${MODAL}&cor=Azul+Marinho&tamanho=M`;
const TRY_ON = `/try-on?${CHOICE}`;
const MODAL_NAVY_M = 1029647678;
const text = pt.tryOn.store;

let shop;

function open(...entries) {
    const router = createMemoryRouter([
        { path: '/loja/:handle', element: <p>página da peça</p> },
        { path: '/login', element: <LoginPage /> },
        { path: '/verify-email', element: <VerifyEmailPage /> },
        { path: '/onboarding', element: <ProtectedRoute><OnboardingPage /></ProtectedRoute> },
        { path: '/try-on', element: <ProtectedRoute><TryOnPage /></ProtectedRoute> },
        { path: '/wardrobe', element: <ProtectedRoute><p>guarda-roupa</p></ProtectedRoute> },
        { path: '/dashboard', element: <p>painel</p> },
    ], { initialEntries: entries });
    render(<RouterProvider router={router} />);
    return router;
}

const at = (router) => router.state.location.pathname + router.state.location.search;
const button = (name) => screen.getByRole('button', { name });
const signedIn = (profile = {}) => app.set({
    user: { uid: 'u1', displayName: 'Ana' },
    profile: { onboardingCompleted: true, ...profile },
});

beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    clearCatalogCache();
    app.set({ user: null, needsEmailVerification: false, profile: { onboardingCompleted: true, modelPhotoUrl: 'https://fotos.test/eu.jpg' } });
    app.getOutfits.mockResolvedValue([{ id: 'o1', name: 'Look salvo', itemIds: ['w1'] }]);
    app.generateImage.mockResolvedValue('data:image/png;base64,AA');
    shop = createFakeStorefront();
    vi.stubGlobal('fetch', vi.fn(shop.fetch));
    URL.createObjectURL = vi.fn(() => 'blob:foto');
    URL.revokeObjectURL = vi.fn();
    window.scrollTo = vi.fn();
    Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
    vi.unstubAllGlobals();
    delete Element.prototype.scrollIntoView;
});

describe('from the store to the try-on', () => {
    it('explains the login, comes back with the piece chosen and generates in one tap', async () => {
        const router = open(`/loja/${MODAL}`, TRY_ON);

        expect(await screen.findByRole('heading', { level: 1, name: text.signInTitle })).toBeInTheDocument();
        expect(screen.getByText(text.signInDescription)).toBeInTheDocument();
        expect(screen.getByRole('link', { name: text.backToStore })).toHaveAttribute('href', `/loja/${MODAL}?cor=Azul+Marinho`);

        await userEvent.click(button(/Google/));
        expect(await screen.findByText('Camiseta Tech Modal')).toBeInTheDocument();
        expect(at(router)).toBe(TRY_ON);
        expect(screen.getByText('Azul Marinho · M')).toBeInTheDocument();

        // Nothing of the wardrobe is in the way.
        expect(screen.queryByText('Camisa do guarda-roupa')).not.toBeInTheDocument();
        expect(screen.queryByText(pt.tryOn.advancedMode)).not.toBeInTheDocument();
        expect(app.getOutfits).not.toHaveBeenCalled();

        await userEvent.click(button(text.generate));
        const buy = await screen.findByRole('link', { name: text.buy });
        const [prompt, person, garments] = app.generateImage.mock.calls[0];
        expect(prompt).toContain('Camiseta Tech Modal, Azul Marinho');
        expect(prompt).toContain('shows another person wearing it');
        expect(person).toBe('comprimida:https://fotos.test/eu.jpg');
        expect(garments).toEqual([expect.stringMatching(/^comprimida:.*tech-modal-11-transparente.*-1024-1024\.webp$/)]);
        expect(buy).toHaveAttribute('href', `/loja/${MODAL}?variante=${MODAL_NAVY_M}`);

        // The look history and the saved outfits are about the wardrobe.
        expect(app.recordTryOnEvent).not.toHaveBeenCalled();
    });

    it('takes the piece through a new account: e-mail confirmation and onboarding', async () => {
        app.set({ profile: { onboardingCompleted: false } });
        const router = open(TRY_ON);

        await userEvent.click(await screen.findByRole('tab', { name: 'Criar conta' }));
        await userEvent.type(screen.getByLabelText('E-mail'), 'ana@example.com');
        await userEvent.type(screen.getByLabelText('Senha'), 'segredo1');
        await userEvent.click(button('Criar conta'));

        expect(await screen.findByText(text.verifyEmail)).toBeInTheDocument();
        expect(at(router)).toBe(`/verify-email?${CHOICE}`);
        await userEvent.click(button('Já confirmei'));

        expect(await screen.findByText(text.onboarding)).toBeInTheDocument();
        expect(at(router)).toBe(`/onboarding?${CHOICE}`);
        while (screen.queryByRole('button', { name: 'Continuar' })) await userEvent.click(button('Continuar'));
        await userEvent.click(button(pt.onboarding.saveButton));

        expect(await screen.findByText('Azul Marinho · M')).toBeInTheDocument();
        expect(at(router)).toBe(TRY_ON);
    });

    it('"back" from the login leaves for the store instead of returning to the login', async () => {
        const router = open(`/loja/${MODAL}`, TRY_ON);
        await screen.findByRole('heading', { level: 1, name: text.signInTitle });

        await act(() => router.navigate(-1));

        expect(screen.getByText('página da peça')).toBeInTheDocument();
    });

    it('without a saved photo, the main button asks for one and then generates', async () => {
        signedIn();
        open(TRY_ON);
        await screen.findByText('Azul Marinho · M');
        const picker = document.getElementById('user-photo-upload');
        const openPicker = vi.spyOn(picker, 'click').mockImplementation(() => {});

        await userEvent.click(button(text.choosePhoto));
        expect(openPicker).toHaveBeenCalled();
        expect(screen.queryByRole('button', { name: text.generate })).not.toBeInTheDocument();

        await userEvent.upload(picker, new File(['foto'], 'eu.jpg', { type: 'image/jpeg' }));
        await userEvent.click(await screen.findByRole('button', { name: 'Usar foto inteira' }));
        await waitFor(() => expect(button(text.generate)).toBeEnabled());
        // The photo can be swapped, but not deleted from the profile by accident.
        expect(screen.getByLabelText(text.changePhoto)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Remover' })).not.toBeInTheDocument();
    });

    it('says when the store does not answer, and tries again', async () => {
        signedIn({ modelPhotoUrl: 'https://fotos.test/eu.jpg' });
        shop.setCatalogDown(true);
        open(TRY_ON);

        expect(await screen.findByRole('alert')).toHaveTextContent(text.error);
        expect(button(text.generate)).toBeDisabled();

        shop.setCatalogDown(false);
        await userEvent.click(button(text.retry));
        expect(await screen.findByText('Azul Marinho · M')).toBeInTheDocument();
        expect(button(text.generate)).toBeEnabled();
    });

    it.each([
        ['a piece that left the store', 'loja=peca-que-saiu&cor=Preto'],
        ['a color the piece does not have', `loja=${MODAL}&cor=Verde`],
        ['a color without a photo of its own', `loja=${MODAL}&cor=Branco&tamanho=M`],
    ])('does not offer another garment in place of %s', async (_, query) => {
        signedIn({ modelPhotoUrl: 'https://fotos.test/eu.jpg' });
        open(`/try-on?${query}`);

        expect(await screen.findByRole('alert')).toHaveTextContent(text.unavailable);
        expect(screen.getByRole('link', { name: text.seeStore })).toHaveAttribute('href', '/loja');
        expect(button(text.generate)).toBeDisabled();
    });
});

describe('everyone else', () => {
    it('signs in as before, with the usual page and destination', async () => {
        const router = open('/wardrobe');

        expect(await screen.findByRole('heading', { level: 1, name: pt.experienceV2.auth.title })).toBeInTheDocument();
        expect(at(router)).toBe('/login');
        expect(screen.queryByRole('link', { name: text.backToStore })).not.toBeInTheDocument();

        await userEvent.click(button(/Google/));
        await waitFor(() => expect(at(router)).toBe('/dashboard'));
    });

    it('keeps the wardrobe selection in the try-on opened from the app', async () => {
        signedIn({ modelPhotoUrl: 'https://fotos.test/eu.jpg' });
        open('/try-on');

        expect(await screen.findByRole('button', { name: /Camisa do guarda-roupa/ })).toBeInTheDocument();
        expect(await screen.findByRole('button', { name: 'Look salvo' })).toBeInTheDocument();
        expect(fetch).not.toHaveBeenCalled();
    });
});
