import { describe, expect, it } from 'vitest';
import { authErrorMessage } from './authErrors';

const t = (key) => key;
const err = (code) => ({ code });

describe('authErrorMessage', () => {
    it('stays silent when the user closed the popup', () => {
        expect(authErrorMessage(err('auth/popup-closed-by-user'), t)).toBe('');
        expect(authErrorMessage(err('auth/cancelled-popup-request'), t)).toBe('');
    });

    it('explains an address already registered (e.g. via Google) on sign-up', () => {
        expect(authErrorMessage(err('auth/email-already-in-use'), t, 'signUp')).toBe('auth.errors.emailInUse');
    });

    it('covers wrong password, unknown user and Google-only accounts with one message', () => {
        for (const code of ['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-login-credentials']) {
            expect(authErrorMessage(err(code), t)).toBe('auth.errors.invalidCredential');
        }
    });

    it('maps form and rate-limit errors', () => {
        expect(authErrorMessage(err('auth/invalid-email'), t)).toBe('auth.errors.invalidEmail');
        expect(authErrorMessage(err('auth/weak-password'), t, 'signUp')).toBe('auth.errors.weakPassword');
        expect(authErrorMessage(err('auth/too-many-requests'), t)).toBe('auth.errors.tooManyRequests');
        expect(authErrorMessage(err('auth/operation-not-allowed'), t)).toBe('auth.errors.operationNotAllowed');
    });

    it('falls back to a message that fits the action', () => {
        expect(authErrorMessage(new Error('boom'), t)).toBe('auth.errors.generic');
        expect(authErrorMessage(new Error('boom'), t, 'signUp')).toBe('auth.errors.signUpGeneric');
        expect(authErrorMessage(new Error('boom'), t, 'reset')).toBe('auth.errors.resetGeneric');
        expect(authErrorMessage(new Error('boom'), t, 'verify')).toBe('auth.errors.verifyGeneric');
    });
});
