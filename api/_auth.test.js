import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    getAdminAuth: vi.fn(),
    getAdminDb: vi.fn(),
    consumeUsage: vi.fn(),
}));

vi.mock('./_firebaseAdmin.js', () => ({
    getAdminAuth: mocks.getAdminAuth,
    getAdminDb: mocks.getAdminDb,
}));

import { AuthError, handleAuthError, isUnverifiedPasswordUser, requireAuth } from './_auth.js';

function tokenFor(provider, emailVerified) {
    return {
        uid: `uid-${provider}`,
        email: 'someone@example.com',
        email_verified: emailVerified,
        firebase: { sign_in_provider: provider },
    };
}

function withToken(decoded) {
    mocks.getAdminAuth.mockReturnValue({ verifyIdToken: vi.fn().mockResolvedValue(decoded) });
}

const authedRequest = (extra = {}) => ({
    method: 'POST',
    headers: { authorization: 'Bearer test-token' },
    body: {},
    ...extra,
});

function mockResponse() {
    const res = {
        statusCode: 200,
        body: undefined,
        headers: {},
        setHeader(name, value) { res.headers[name] = value; },
        status(code) { res.statusCode = code; return res; },
        json(payload) { res.body = payload; return res; },
        end() { return res; },
    };
    return res;
}

describe('authentication errors', () => {
    beforeEach(() => {
        mocks.getAdminAuth.mockReset();
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('keeps Firebase Admin configuration details out of the client error', async () => {
        const internalError = new Error('private service account configuration');
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        mocks.getAdminAuth.mockImplementation(() => {
            throw internalError;
        });

        await expect(requireAuth({
            headers: { authorization: 'Bearer test-token' },
        })).rejects.toMatchObject({
            name: 'AuthError',
            status: 500,
            message: 'Authentication service unavailable',
        });

        expect(consoleError).toHaveBeenCalledWith(
            'Firebase Admin authentication is unavailable:',
            internalError,
        );
    });

    it('rejects a missing bearer token with 401', async () => {
        await expect(requireAuth({ headers: {} })).rejects.toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
    });

    it('rejects an invalid token with 401', async () => {
        mocks.getAdminAuth.mockReturnValue({ verifyIdToken: vi.fn().mockRejectedValue(new Error('bad')) });
        await expect(requireAuth(authedRequest())).rejects.toMatchObject({ status: 401, code: 'UNAUTHORIZED' });
    });
});

describe('email verification gate', () => {
    beforeEach(() => {
        mocks.getAdminAuth.mockReset();
    });

    it('only flags password sign-ins whose address is unconfirmed', () => {
        expect(isUnverifiedPasswordUser(tokenFor('password', false))).toBe(true);
        expect(isUnverifiedPasswordUser(tokenFor('password', undefined))).toBe(true);
        expect(isUnverifiedPasswordUser(tokenFor('password', true))).toBe(false);
        expect(isUnverifiedPasswordUser(tokenFor('google.com', false))).toBe(false);
        expect(isUnverifiedPasswordUser(tokenFor('apple.com', false))).toBe(false);
        expect(isUnverifiedPasswordUser(tokenFor('facebook.com', false))).toBe(false);
    });

    it('lets an unverified password user through routes that do not ask for verification', async () => {
        withToken(tokenFor('password', false));
        await expect(requireAuth(authedRequest())).resolves.toMatchObject({ uid: 'uid-password' });
    });

    it('rejects an unverified password user with 403 EMAIL_NOT_VERIFIED when verification is required', async () => {
        withToken(tokenFor('password', false));
        await expect(requireAuth(authedRequest(), { requireVerifiedEmail: true })).rejects.toMatchObject({
            name: 'AuthError',
            status: 403,
            code: 'EMAIL_NOT_VERIFIED',
        });
    });

    it('accepts a verified password user when verification is required', async () => {
        withToken(tokenFor('password', true));
        await expect(requireAuth(authedRequest(), { requireVerifiedEmail: true }))
            .resolves.toMatchObject({ uid: 'uid-password' });
    });

    it.each(['google.com', 'apple.com'])('keeps %s users working as before, verified flag or not', async (provider) => {
        withToken(tokenFor(provider, false));
        await expect(requireAuth(authedRequest(), { requireVerifiedEmail: true }))
            .resolves.toMatchObject({ uid: `uid-${provider}` });
    });

    it('reports the error code in the JSON body', () => {
        const res = mockResponse();
        expect(handleAuthError(res, new AuthError(403, 'Email address not verified', 'EMAIL_NOT_VERIFIED'))).toBe(true);
        expect(res.statusCode).toBe(403);
        expect(res.body).toEqual({ error: 'EMAIL_NOT_VERIFIED', message: 'Email address not verified' });

        const res401 = mockResponse();
        handleAuthError(res401, new AuthError(401, 'Invalid or expired token'));
        expect(res401.body.error).toBe('UNAUTHORIZED');
    });
});

// Every route that spends Gemini or chat quota must refuse unconfirmed
// email/password accounts before doing any work.
// Each case imports a whole route module the first time it runs, which can take
// several seconds on a busy machine, so the default 5 s limit is too tight.
describe('AI routes require a confirmed email for password accounts', { timeout: 30000 }, () => {
    const LOADERS = {
        chat: () => import('./chat.js'),
        'gemini-image-analyze': () => import('./gemini-image-analyze.js'),
        'gemini-image-generate': () => import('./gemini-image-generate.js'),
        'gemini-look-evaluate': () => import('./gemini-look-evaluate.js'),
        'gemini-photo-cleanup': () => import('./gemini-photo-cleanup.js'),
        'gemini-profile-analyze': () => import('./gemini-profile-analyze.js'),
    };
    const ROUTES = Object.keys(LOADERS);

    beforeEach(() => {
        vi.stubEnv('N8N_WEBHOOK_URL', 'https://n8n.invalid/webhook');
        vi.stubEnv('GOOGLE_AI_API_KEY', 'test-key');
        mocks.getAdminAuth.mockReset();
        mocks.getAdminDb.mockReset();
        mocks.getAdminDb.mockImplementation(() => {
            throw new Error('the gate must run before any database access');
        });
    });

    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it.each(ROUTES)('%s answers 403 EMAIL_NOT_VERIFIED to an unconfirmed password account', async (route) => {
        withToken(tokenFor('password', false));
        const { default: handler } = await LOADERS[route]();
        const res = mockResponse();

        await handler(authedRequest(), res);

        expect(res.statusCode).toBe(403);
        expect(res.body).toMatchObject({ error: 'EMAIL_NOT_VERIFIED' });
        expect(mocks.getAdminDb).not.toHaveBeenCalled();
    });

    it.each(ROUTES)('%s lets a Google account past the gate', async (route) => {
        withToken(tokenFor('google.com', false));
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const { default: handler } = await LOADERS[route]();
        const res = mockResponse();

        await handler(authedRequest(), res);

        // The empty body fails later (validation, usage...), but never on auth.
        expect(res.statusCode).not.toBe(401);
        expect(res.statusCode).not.toBe(403);
    });
});
