import { getAdminAuth } from './_firebaseAdmin.js';

/**
 * True when the token was minted by an email/password sign-in whose address has
 * not been confirmed yet. Google and Apple vouch for the address themselves, so
 * only the `password` provider is held to this; other providers are untouched.
 *
 * @param {import('firebase-admin/auth').DecodedIdToken} token
 */
export function isUnverifiedPasswordUser(token) {
    return token?.firebase?.sign_in_provider === 'password' && token.email_verified !== true;
}

/**
 * Verifies the Firebase ID token from the Authorization header.
 *
 * Pass `{ requireVerifiedEmail: true }` on routes that spend paid AI quota
 * (Gemini, chat): an email/password account must have confirmed its address
 * before it can use them, so throwaway sign-ups can't burn the budget.
 *
 * @param {import('http').IncomingMessage} req
 * @param {{ requireVerifiedEmail?: boolean }} [options]
 * @returns {Promise<{uid: string, token: import('firebase-admin/auth').DecodedIdToken}>}
 * @throws {AuthError} with a `.status` when auth fails
 */
export async function requireAuth(req, { requireVerifiedEmail = false } = {}) {
    const header = req.headers.authorization || req.headers.Authorization || '';
    const match = /^Bearer\s+(.+)$/i.exec(header);

    if (!match) {
        throw new AuthError(401, 'Missing or malformed Authorization header');
    }

    const idToken = match[1].trim();

    let adminAuth;
    try {
        adminAuth = getAdminAuth();
    } catch (err) {
        // Misconfiguration is a server error, but its details must stay in server logs.
        console.error('Firebase Admin authentication is unavailable:', err);
        throw new AuthError(500, 'Authentication service unavailable');
    }

    let decoded;
    try {
        decoded = await adminAuth.verifyIdToken(idToken);
    } catch {
        throw new AuthError(401, 'Invalid or expired token');
    }

    if (requireVerifiedEmail && isUnverifiedPasswordUser(decoded)) {
        throw new AuthError(403, 'Email address not verified', 'EMAIL_NOT_VERIFIED');
    }

    return { uid: decoded.uid, token: decoded };
}

export class AuthError extends Error {
    constructor(status, message, code = 'UNAUTHORIZED') {
        super(message);
        this.name = 'AuthError';
        this.status = status;
        this.code = code;
    }
}

/**
 * Helper to turn an AuthError (or any error) into a JSON response.
 * @returns {boolean} true if a response was sent
 */
export function handleAuthError(res, err) {
    if (err instanceof AuthError) {
        res.status(err.status).json({ error: err.code, message: err.message });
        return true;
    }
    return false;
}
