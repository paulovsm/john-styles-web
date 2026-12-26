import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fb = vi.hoisted(() => ({
    auth: { currentUser: null, languageCode: null },
    authListener: null,
    sessionPending: false,
    createUserWithEmailAndPassword: vi.fn(),
    signInWithEmailAndPassword: vi.fn(),
    sendEmailVerification: vi.fn(),
    sendPasswordResetEmail: vi.fn(),
    updateProfile: vi.fn(),
}));

vi.mock('firebase/auth', () => ({
    signInWithPopup: vi.fn(),
    signInWithRedirect: vi.fn(),
    getRedirectResult: vi.fn(() => Promise.resolve(null)),
    signOut: vi.fn(),
    onAuthStateChanged: (_auth, cb) => {
        fb.authListener = cb;
        if (!fb.sessionPending) cb(fb.auth.currentUser);
        return () => {};
    },
    createUserWithEmailAndPassword: fb.createUserWithEmailAndPassword,
    signInWithEmailAndPassword: fb.signInWithEmailAndPassword,
    sendEmailVerification: fb.sendEmailVerification,
    sendPasswordResetEmail: fb.sendPasswordResetEmail,
    updateProfile: fb.updateProfile,
}));
vi.mock('../services/auth/firebaseConfig', () => ({
    auth: fb.auth,
    googleProvider: {},
    facebookProvider: {},
    appleProvider: {},
}));
vi.mock('i18next', () => ({ default: { language: 'en' } }));

import { AuthProvider, useAuth } from './AuthContext';

// Hands each render's context value to the test through an effect, so the
// latest value is always readable as ref.current.
function Capture({ onValue }) {
    const value = useAuth();
    React.useEffect(() => { onValue(value); });
    return null;
}

function renderAuth() {
    const ref = { current: null };
    render(<AuthProvider><Capture onValue={(value) => { ref.current = value; }} /></AuthProvider>);
    return ref;
}

function passwordUser(overrides = {}) {
    return {
        uid: 'u1',
        email: 'ana@example.com',
        emailVerified: false,
        displayName: null,
        providerData: [{ providerId: 'password' }],
        reload: vi.fn().mockResolvedValue(),
        getIdToken: vi.fn().mockResolvedValue('token'),
        ...overrides,
    };
}

describe('AuthContext email/password', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        fb.auth.currentUser = null;
        fb.auth.languageCode = null;
    });

    it('creates the account and sends the confirmation email in the app language', async () => {
        const user = passwordUser();
        fb.createUserWithEmailAndPassword.mockResolvedValue({ user });
        fb.sendEmailVerification.mockResolvedValue();
        const ctx = renderAuth();

        const result = await act(() => ctx.current.signUpWithEmail(' ana@example.com ', 'secret1'));

        expect(fb.createUserWithEmailAndPassword).toHaveBeenCalledWith(fb.auth, 'ana@example.com', 'secret1');
        expect(fb.sendEmailVerification).toHaveBeenCalledWith(user, { url: `${window.location.origin}/verify-email` });
        expect(fb.auth.languageCode).toBe('en');
        expect(result.verificationError).toBeNull();
        // Starts the resend cooldown on the verification screen.
        expect(ctx.current.verificationSentAt).toEqual(expect.any(Number));
    });

    it('puts the store piece in the confirmation link, which opens in another tab', async () => {
        window.history.replaceState(null, '', '/login?loja=camiseta-tech-modal-trabalho&cor=Preto&tamanho=G');
        const user = passwordUser();
        fb.createUserWithEmailAndPassword.mockResolvedValue({ user });
        fb.sendEmailVerification.mockResolvedValue();
        const ctx = renderAuth();

        await act(() => ctx.current.signUpWithEmail('ana@example.com', 'secret1'));
        window.history.replaceState(null, '', '/');

        expect(fb.sendEmailVerification).toHaveBeenCalledWith(user, {
            url: `${window.location.origin}/verify-email?loja=camiseta-tech-modal-trabalho&cor=Preto&tamanho=G`,
        });
    });

    it('keeps the new account when the confirmation email fails, and reports it', async () => {
        const sendError = Object.assign(new Error('quota'), { code: 'auth/too-many-requests' });
        fb.createUserWithEmailAndPassword.mockResolvedValue({ user: passwordUser() });
        fb.sendEmailVerification.mockRejectedValue(sendError);
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const ctx = renderAuth();

        const result = await act(() => ctx.current.signUpWithEmail('ana@example.com', 'secret1'));

        expect(result.verificationError).toBe(sendError);
        expect(ctx.current.verificationSendError).toBe(sendError);
        // Nothing went out, so "Resend" must not be held.
        expect(ctx.current.verificationSentAt).toBeNull();
    });

    it('retries without a continue URL when this domain is not authorized', async () => {
        fb.sendPasswordResetEmail
            .mockRejectedValueOnce({ code: 'auth/unauthorized-continue-uri' })
            .mockResolvedValueOnce();
        const ctx = renderAuth();

        await act(() => ctx.current.resetPassword('ana@example.com'));

        expect(fb.sendPasswordResetEmail).toHaveBeenNthCalledWith(1, fb.auth, 'ana@example.com', { url: `${window.location.origin}/login` });
        expect(fb.sendPasswordResetEmail).toHaveBeenNthCalledWith(2, fb.auth, 'ana@example.com', undefined);
    });

    it('flags an unconfirmed password account and clears it after the link is opened', async () => {
        const user = passwordUser();
        fb.auth.currentUser = user;
        const ctx = renderAuth();
        expect(ctx.current.needsEmailVerification).toBe(true);

        user.reload.mockImplementation(async () => { user.emailVerified = true; });
        let verified;
        await act(async () => { verified = await ctx.current.refreshEmailVerification(); });

        expect(verified).toBe(true);
        // A fresh token carries email_verified=true to the server right away.
        expect(user.getIdToken).toHaveBeenCalledWith(true);
        await waitFor(() => expect(ctx.current.needsEmailVerification).toBe(false));
    });

    it('does not ask Google accounts to verify', () => {
        fb.auth.currentUser = passwordUser({ providerData: [{ providerId: 'google.com' }] });
        const ctx = renderAuth();
        expect(ctx.current.needsEmailVerification).toBe(false);
    });

    it('saves the display name to the Firebase profile', async () => {
        const user = passwordUser();
        fb.auth.currentUser = user;
        fb.updateProfile.mockResolvedValue();
        const ctx = renderAuth();

        await act(() => ctx.current.updateDisplayName('  Ana Souza '));

        expect(fb.updateProfile).toHaveBeenCalledWith(user, { displayName: 'Ana Souza' });
    });
});

describe('AuthContext while the session is still unknown', () => {
    const Page = () => {
        const { loading, currentUser } = useAuth();
        return <p>{loading ? 'sem saber' : (currentUser?.email ?? 'visitante')}</p>;
    };
    const visit = (path) => {
        window.history.replaceState(null, '', path);
        render(<AuthProvider><Page /></AuthProvider>);
    };

    beforeEach(() => {
        fb.auth.currentUser = null;
        fb.sessionPending = true;
    });

    afterEach(() => {
        fb.sessionPending = false;
        window.history.replaceState(null, '', '/');
    });

    it.each(['/loja', '/loja/camiseta-tech-modal-trabalho', '/teste-novo-app/loja'])('opens the store at once (%s)', (path) => {
        visit(path);
        expect(screen.getByText('sem saber')).toBeInTheDocument();
        act(() => fb.authListener({ ...passwordUser(), emailVerified: true }));
        expect(screen.getByText('ana@example.com')).toBeInTheDocument();
    });

    it.each(['/', '/dashboard', '/lojas', '/try-on?loja=camiseta-tech-modal-trabalho'])('holds the other pages (%s)', (path) => {
        visit(path);
        expect(screen.queryByText('sem saber')).not.toBeInTheDocument();
        act(() => fb.authListener(null));
        expect(screen.getByText('visitante')).toBeInTheDocument();
    });
});
