import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
    signInWithPopup,
    signInWithRedirect,
    getRedirectResult,
    signOut,
    onAuthStateChanged,
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    sendEmailVerification,
    sendPasswordResetEmail,
    updateProfile
} from 'firebase/auth';
import i18n from 'i18next';
import { auth, googleProvider, facebookProvider, appleProvider } from '../services/auth/firebaseConfig';
import { needsEmailVerification } from '../utils/userIdentity';
import { getCurrentExperience } from '../experience/experience';
import { keepTryOn } from '../storefront/tryOnLink';

/**
 * iOS Safari partitions the storage of the firebaseapp.com auth domain, so the
 * state signInWithRedirect leaves behind is unreachable when the user comes
 * back: getRedirectResult finds nothing, the session never starts and the login
 * loops. The popup keeps the whole exchange in one window and reports back to
 * the opener, so it works there. Popups are the default everywhere for that
 * reason; redirect is only for in-app webviews (Instagram, Facebook, LinkedIn),
 * which block window.open outright.
 */
function isInAppWebview() {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    return /FBAN|FBAV|Instagram|Line|Twitter|LinkedInApp/i.test(ua);
}

// A popup the browser refuses is not an error the user can act on: fall back to
// redirect instead of dead-ending sign-in.
const POPUP_UNAVAILABLE = new Set([
    'auth/popup-blocked',
    'auth/operation-not-supported-in-this-environment',
    'auth/web-storage-unsupported'
]);

async function signIn(provider) {
    if (isInAppWebview()) {
        return signInWithRedirect(auth, provider);
    }

    try {
        return await signInWithPopup(auth, provider);
    } catch (error) {
        if (POPUP_UNAVAILABLE.has(error?.code)) {
            return signInWithRedirect(auth, provider);
        }
        throw error;
    }
}

/** Firebase sends its emails in auth.languageCode; keep it on the app's language. */
function applyEmailLanguage() {
    const lng = i18n?.language;
    if (lng) auth.languageCode = lng;
}

/**
 * Where the link in a Firebase email sends the user once the action is done.
 * The app's own origin is already an authorized domain (OAuth popups need it).
 */
function continueSettings(path) {
    if (typeof window === 'undefined' || !window.location?.origin) return undefined;
    // Keep the preview (/teste-novo-app) inside the preview after the link.
    const base = getCurrentExperience().basename.replace(/\/$/, '');
    // The link opens in another tab or browser: a store piece on its way to
    // the try-on only gets there if it is in the address.
    return { url: `${window.location.origin}${base}${keepTryOn(path, window.location.search)}` };
}

/**
 * Sends a Firebase email with a continue URL, retrying without one if this
 * origin is not on the project's authorized-domains list: the email still
 * works, it just ends on Firebase's own confirmation page.
 */
async function withContinueUrl(send, path) {
    const settings = continueSettings(path);
    if (!settings) return send(undefined);
    try {
        return await send(settings);
    } catch (error) {
        if (error?.code === 'auth/unauthorized-continue-uri' || error?.code === 'auth/invalid-continue-uri') {
            return send(undefined);
        }
        throw error;
    }
}

/**
 * Whether this visit began in the store, which sells without an account and
 * so does not wait for the session. On phones that wait includes a script from
 * Google: when it hangs, the store would stay blank. Everything that does need
 * the session waits for `loading` by itself (ProtectedRoute, AdminRoute).
 */
function beganInStore() {
    const { pathname } = window.location;
    const page = pathname.slice(getCurrentExperience(pathname).basename.replace(/\/$/, '').length);
    return page === '/loja' || page.startsWith('/loja/');
}

const AuthContext = createContext();

export function useAuth() {
    return useContext(AuthContext);
}

export function AuthProvider({ children }) {
    const [currentUser, setCurrentUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [opensAtOnce] = useState(beganInStore);
    // Firebase mutates the same User object on reload()/updateProfile(), which
    // React can't see; bumping this re-renders consumers with the fresh fields.
    const [, setUserRevision] = useState(0);
    const refreshUserState = useCallback(() => setUserRevision((n) => n + 1), []);
    // Set when sign-up succeeded but the confirmation email did not go out, so
    // the verification screen can say so instead of claiming it was sent.
    const [verificationSendError, setVerificationSendError] = useState(null);
    // When the last confirmation email went out (ms), so the verification
    // screen can hold "Resend" for a cooldown — including right after sign-up,
    // whose email is sent here, often after that screen has already opened.
    const [verificationSentAt, setVerificationSentAt] = useState(null);

    function loginWithGoogle() {
        return signIn(googleProvider);
    }

    function loginWithFacebook() {
        return signIn(facebookProvider);
    }

    function loginWithApple() {
        return signIn(appleProvider);
    }

    async function sendVerificationEmail(user = auth.currentUser) {
        if (!user) throw Object.assign(new Error('Not authenticated'), { code: 'auth/no-current-user' });
        applyEmailLanguage();
        // Marked before the request so the resend button is already held while
        // it is in flight; cleared again if it fails.
        setVerificationSentAt(Date.now());
        try {
            await withContinueUrl((settings) => sendEmailVerification(user, settings), '/verify-email');
        } catch (error) {
            setVerificationSentAt(null);
            throw error;
        }
        setVerificationSendError(null);
    }

    /**
     * Creates an email/password account and sends the confirmation email. The
     * account exists (and is signed in) even if that email fails to go out —
     * the verification screen offers a resend — so the send error is reported
     * in the result instead of being thrown.
     */
    async function signUpWithEmail(email, password) {
        const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
        let verificationError = null;
        try {
            await sendVerificationEmail(credential.user);
        } catch (error) {
            console.error('Could not send verification email', error);
            verificationError = error;
        }
        setVerificationSendError(verificationError);
        return { user: credential.user, verificationError };
    }

    function loginWithEmail(email, password) {
        return signInWithEmailAndPassword(auth, email.trim(), password);
    }

    async function resetPassword(email) {
        applyEmailLanguage();
        await withContinueUrl((settings) => sendPasswordResetEmail(auth, email.trim(), settings), '/login');
    }

    /**
     * Re-reads the user from Firebase (the confirmation link is opened in
     * another tab or device) and forces a new ID token, so the server — which
     * checks the token's email_verified claim — sees the change right away.
     * @returns {Promise<boolean>} whether the email is now verified
     */
    const refreshEmailVerification = useCallback(async () => {
        const user = auth.currentUser;
        if (!user) return false;
        await user.reload();
        const fresh = auth.currentUser;
        if (fresh?.emailVerified) {
            await fresh.getIdToken(true);
        }
        refreshUserState();
        return Boolean(fresh?.emailVerified);
    }, [refreshUserState]);

    async function updateDisplayName(name) {
        const user = auth.currentUser;
        if (!user) throw new Error('Not authenticated');
        await updateProfile(user, { displayName: name.trim() });
        refreshUserState();
    }

    function logout() {
        return signOut(auth);
    }

    // Completes the redirect flow when the user comes back from the provider.
    useEffect(() => {
        getRedirectResult(auth).catch((error) => {
            console.error('Redirect sign-in failed', error);
        });
    }, []);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, (user) => {
            setCurrentUser(user);
            setLoading(false);
        });

        return unsubscribe;
    }, []);

    const value = {
        currentUser,
        loginWithGoogle,
        loginWithFacebook,
        loginWithApple,
        signUpWithEmail,
        loginWithEmail,
        sendVerificationEmail,
        resetPassword,
        refreshEmailVerification,
        updateDisplayName,
        needsEmailVerification: needsEmailVerification(currentUser),
        verificationSendError,
        verificationSentAt,
        logout,
        loading
    };

    return (
        <AuthContext.Provider value={value}>
            {(opensAtOnce || !loading) && children}
        </AuthContext.Provider>
    );
}
