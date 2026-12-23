import { describe, expect, it, vi } from 'vitest';
import {
    ANONYMIZED_AUTHOR,
    deleteAccount,
    formatSummary,
    resolveAccount,
} from './_accountDeletion.js';
import { revokeToken } from './_googleOAuth.js';

const UID = 'u1';
const EMAIL = 'ana@example.com';

function notFound() {
    return Object.assign(new Error('There is no user record'), { code: 'auth/user-not-found' });
}

/**
 * In-memory stand-in for the Admin SDK pieces the deletion touches. Stateful,
 * so a second run sees what the first one left behind. Every write lands in
 * `calls`, in order.
 */
function fakeFirebase({
    authUser = { uid: UID, email: 'Ana@Example.com' },
    docs = {
        [`users/${UID}`]: { plan: 'free' },
        [`users/${UID}/data/profile`]: { name: 'Ana' },
        [`users/${UID}/data/usageLimits`]: { chat: 1 },
        [`users/${UID}/wardrobe/w1`]: {},
        [`users/${UID}/wardrobe/w2`]: {},
        [`users/${UID}/historyEvents/e1`]: {},
        [`users/${UID}/historyEvents/e2`]: {},
        [`users/${UID}/historyEvents/e3`]: {},
        [`users/${UID}/private/googleCalendar`]: { refreshToken: 'refresh-123' },
        'blogComments/c1': { email: EMAIL, status: 'approved', authorName: 'Ana', postSlug: 'post-a' },
        'blogComments/c2': { email: EMAIL, status: 'pending', authorName: 'Ana', postSlug: 'post-b' },
        'blogComments/c3': { email: 'outra@example.com', status: 'approved', authorName: 'Bia', postSlug: 'post-a' },
        'blogAdminAudit/a1': { actorUid: 'boss', targetUid: UID, targetEmail: EMAIL },
        'blogPosts/p1': { createdBy: UID },
    },
    files = [`users/${UID}/wardrobe/w1.jpg`, `users/${UID}/gallery/1.jpg`, `blog/${UID}/cover.jpg`, 'users/other/x.jpg'],
} = {}) {
    const state = { docs: new Map(Object.entries(docs)), files: new Set(files), authUser };
    const calls = [];
    const failures = {};
    const maybeFail = (name) => {
        if (failures[name] > 0) {
            failures[name] -= 1;
            throw new Error(`${name} indisponível`);
        }
    };

    const docRef = (path) => ({
        path,
        id: path.split('/').pop(),
        get: async () => ({ exists: state.docs.has(path), data: () => state.docs.get(path) }),
        listCollections: async () => {
            const prefix = `${path}/`;
            const ids = new Set();
            for (const key of state.docs.keys()) {
                if (key.startsWith(prefix)) ids.add(key.slice(prefix.length).split('/')[0]);
            }
            return [...ids].map((id) => collectionRef(`${path}/${id}`));
        },
    });

    const docsIn = (path) => [...state.docs.keys()].filter((key) => {
        const rest = key.slice(path.length + 1);
        return key.startsWith(`${path}/`) && !rest.includes('/');
    });

    const collectionRef = (path, filters = []) => {
        const matching = () => docsIn(path).filter((key) => filters.every(([field, value]) => state.docs.get(key)[field] === value));
        return {
            id: path.split('/').pop(),
            where: (field, op, value) => collectionRef(path, [...filters, [field, value]]),
            count: () => ({ get: async () => ({ data: () => ({ count: matching().length }) }) }),
            get: async () => ({ docs: matching().map((key) => ({ id: key.split('/').pop(), ref: docRef(key), data: () => state.docs.get(key) })) }),
        };
    };

    const db = {
        doc: docRef,
        collection: (name) => collectionRef(name),
        batch: () => {
            const ops = [];
            return {
                update: (ref, data) => ops.push(() => {
                    calls.push(['update', ref.path, data]);
                    state.docs.set(ref.path, { ...state.docs.get(ref.path), ...data });
                }),
                delete: (ref) => ops.push(() => {
                    calls.push(['delete', ref.path]);
                    state.docs.delete(ref.path);
                }),
                commit: async () => {
                    maybeFail('batch');
                    ops.forEach((op) => op());
                },
            };
        },
        recursiveDelete: vi.fn(async (ref) => {
            maybeFail('recursiveDelete');
            calls.push(['recursiveDelete', ref.path]);
            for (const key of [...state.docs.keys()]) {
                if (key === ref.path || key.startsWith(`${ref.path}/`)) state.docs.delete(key);
            }
        }),
    };

    const bucket = {
        getFiles: async ({ prefix }) => [[...state.files].filter((name) => name.startsWith(prefix)).map((name) => ({ name }))],
        deleteFiles: vi.fn(async ({ prefix }) => {
            maybeFail('deleteFiles');
            calls.push(['deleteFiles', prefix]);
            for (const name of [...state.files]) if (name.startsWith(prefix)) state.files.delete(name);
        }),
    };

    const findUser = (predicate) => {
        if (state.authUser && predicate(state.authUser)) return { ...state.authUser };
        throw notFound();
    };
    const auth = {
        getUser: vi.fn(async (uid) => findUser((user) => user.uid === uid)),
        getUserByEmail: vi.fn(async (email) => findUser((user) => user.email.toLowerCase() === email.toLowerCase())),
        deleteUser: vi.fn(async (uid) => {
            calls.push(['deleteUser', uid]);
            if (!state.authUser || state.authUser.uid !== uid) throw notFound();
            state.authUser = null;
        }),
    };

    const revoke = vi.fn(async () => {
        calls.push(['revoke']);
        return { status: 'revoked' };
    });

    return { auth, db, bucket, revoke, calls, state, failures };
}

const run = (fb, options = {}) => deleteAccount({
    auth: fb.auth,
    db: fb.db,
    bucket: fb.bucket,
    revokeToken: fb.revoke,
    now: () => new Date('2026-12-23T12:00:00Z'),
    target: UID,
    ...options,
});

describe('resolveAccount', () => {
    it('resolves an e-mail to the uid, normalizing the case', async () => {
        const fb = fakeFirebase();
        await expect(resolveAccount(fb.auth, 'ANA@example.com')).resolves.toEqual({ uid: UID, email: EMAIL, inAuth: true });
    });

    it('keeps the uid when the user is already gone from Auth', async () => {
        const fb = fakeFirebase({ authUser: null });
        await expect(resolveAccount(fb.auth, UID)).resolves.toEqual({ uid: UID, email: null, inAuth: false });
    });

    it('rethrows unexpected Auth errors', async () => {
        const fb = fakeFirebase();
        fb.auth.getUser.mockRejectedValueOnce(new Error('network'));
        await expect(resolveAccount(fb.auth, UID)).rejects.toThrow('network');
    });
});

describe('deleteAccount — dry run (default)', () => {
    it('lists what would be deleted and writes nothing', async () => {
        const fb = fakeFirebase();
        const before = new Map(fb.state.docs);
        const summary = await run(fb);

        expect(summary.mode).toBe('dry-run');
        expect(summary.inventory).toMatchObject({
            userDocExists: true,
            subcollections: { data: 2, wardrobe: 2, historyEvents: 3, private: 1 },
            storageFiles: 2,
            calendarConnected: true,
            auditEntries: 1,
            retained: { blogMediaFiles: 1, blogPosts: 1 },
        });
        expect(summary.inventory.comments.approved.map((c) => c.id)).toEqual(['c1']);
        expect(summary.inventory.comments.other.map((c) => c.id)).toEqual(['c2']);

        expect(fb.calls).toEqual([]);
        expect(fb.revoke).not.toHaveBeenCalled();
        expect(fb.auth.deleteUser).not.toHaveBeenCalled();
        expect(fb.db.recursiveDelete).not.toHaveBeenCalled();
        expect(fb.bucket.deleteFiles).not.toHaveBeenCalled();
        expect(fb.state.docs).toEqual(before);
    });

    it('never puts the refresh token in the summary or the report', async () => {
        const summary = await run(fakeFirebase());
        expect(JSON.stringify(summary)).not.toContain('refresh-123');
        expect(formatSummary(summary)).not.toContain('refresh-123');
        expect(formatSummary(summary)).toContain('DRY-RUN');
    });
});

describe('deleteAccount — with confirm', () => {
    it('revokes before deleting private, and deletes Auth last', async () => {
        const fb = fakeFirebase();
        const summary = await run(fb, { confirm: true, target: 'Ana@Example.com' });

        expect(summary.complete).toBe(true);
        expect(summary.errors).toEqual([]);
        const order = fb.calls.map(([op]) => op);
        expect(order[0]).toBe('revoke');
        expect(order.indexOf('revoke')).toBeLessThan(order.indexOf('recursiveDelete'));
        expect(order.at(-1)).toBe('deleteUser');
        expect(fb.revoke).toHaveBeenCalledWith('refresh-123');
        expect(fb.db.recursiveDelete).toHaveBeenCalledWith(expect.objectContaining({ path: `users/${UID}` }));
        expect(fb.bucket.deleteFiles).toHaveBeenCalledWith(expect.objectContaining({ prefix: `users/${UID}/` }));
    });

    it('removes the user subtree, files and Auth user, keeping other users and blog media', async () => {
        const fb = fakeFirebase();
        await run(fb, { confirm: true });

        expect([...fb.state.docs.keys()].filter((key) => key.startsWith(`users/${UID}`))).toEqual([]);
        expect([...fb.state.files].sort()).toEqual([`blog/${UID}/cover.jpg`, 'users/other/x.jpg']);
        expect(fb.state.authUser).toBeNull();
        expect(fb.state.docs.has('blogPosts/p1')).toBe(true);
    });

    it('anonymizes approved comments, deletes the others and leaves other people alone', async () => {
        const fb = fakeFirebase();
        await run(fb, { confirm: true });

        expect(fb.state.docs.get('blogComments/c1')).toMatchObject({
            authorName: ANONYMIZED_AUTHOR,
            email: null,
            status: 'approved',
            postSlug: 'post-a',
        });
        expect(fb.state.docs.has('blogComments/c2')).toBe(false);
        expect(fb.state.docs.get('blogComments/c3')).toMatchObject({ authorName: 'Bia', email: 'outra@example.com' });
        expect(fb.state.docs.get('blogAdminAudit/a1')).toEqual({ actorUid: 'boss', targetUid: UID, targetEmail: null });
    });

    it('deletes approved comments too with deleteComments', async () => {
        const fb = fakeFirebase();
        await run(fb, { confirm: true, deleteComments: true });
        expect(fb.state.docs.has('blogComments/c1')).toBe(false);
        expect(fb.state.docs.has('blogComments/c3')).toBe(true);
    });

    it('goes on when the revocation fails, and reports it', async () => {
        const fb = fakeFirebase();
        fb.revoke.mockRejectedValueOnce(new Error('Token revoke failed: 503'));
        const summary = await run(fb, { confirm: true });

        expect(summary.complete).toBe(true);
        expect(summary.errors).toEqual([]);
        expect(summary.warnings.join(' ')).toMatch(/Falha ao revogar.*503/);
        expect(summary.steps.find((s) => s.step === 'calendarRevoke').status).toBe('warning');
        expect(fb.state.docs.has(`users/${UID}/private/googleCalendar`)).toBe(false);
        expect(fb.state.authUser).toBeNull();
        expect(formatSummary(summary)).toMatch(/myaccount\.google\.com\/permissions/);
    });

    it('skips the revocation when the calendar is not connected', async () => {
        const fb = fakeFirebase();
        fb.state.docs.delete(`users/${UID}/private/googleCalendar`);
        const summary = await run(fb, { confirm: true });
        expect(fb.revoke).not.toHaveBeenCalled();
        expect(summary.complete).toBe(true);
    });
});

describe('deleteAccount — idempotence', () => {
    it('keeps the Auth user after a partial failure and finishes on the next run', async () => {
        const fb = fakeFirebase();
        fb.failures.deleteFiles = 1;

        const first = await run(fb, { confirm: true, target: EMAIL });
        expect(first.complete).toBe(false);
        expect(first.errors).toEqual(['storage: deleteFiles indisponível']);
        expect(fb.auth.deleteUser).not.toHaveBeenCalled();
        expect(first.steps.find((s) => s.step === 'auth').status).toBe('skipped');
        expect(formatSummary(first)).toContain('INCOMPLETA');
        // Everything else went through.
        expect(fb.state.docs.has(`users/${UID}`)).toBe(false);

        const second = await run(fb, { confirm: true, target: EMAIL });
        expect(second.complete).toBe(true);
        expect(fb.revoke).toHaveBeenCalledTimes(1); // token already gone with users/{uid}/private
        expect([...fb.state.files].some((name) => name.startsWith(`users/${UID}/`))).toBe(false);
        expect(fb.state.authUser).toBeNull();
        expect(second.steps.find((s) => s.step === 'firestore').status).toBe('skipped');
    });

    it('is a no-op on an account that is already deleted', async () => {
        const fb = fakeFirebase();
        await run(fb, { confirm: true });
        fb.calls.length = 0;

        const again = await run(fb, { confirm: true });
        expect(again.complete).toBe(true);
        expect(again.inAuth).toBe(false);
        expect(fb.calls).toEqual([]);
        expect(again.steps.every((s) => s.status === 'skipped')).toBe(true);
    });

    it('treats a user deleted from Auth in the meantime as done', async () => {
        const fb = fakeFirebase();
        fb.auth.deleteUser.mockRejectedValueOnce(notFound());
        const summary = await run(fb, { confirm: true });
        expect(summary.complete).toBe(true);
        expect(summary.steps.find((s) => s.step === 'auth').status).toBe('ok');
    });

    it('still handles blog comments when only the e-mail is left', async () => {
        const fb = fakeFirebase({ authUser: null });
        const summary = await run(fb, { confirm: true, target: EMAIL });
        expect(summary.uid).toBeNull();
        expect(summary.warnings[0]).toMatch(/Sem o uid/);
        expect(fb.state.docs.get('blogComments/c1').email).toBeNull();
        expect(fb.db.recursiveDelete).not.toHaveBeenCalled();
    });
});

describe('revokeToken', () => {
    it('posts the token to the Google revoke endpoint', async () => {
        const fetchImpl = vi.fn(async () => ({ ok: true, status: 200 }));
        await expect(revokeToken('rt', { fetchImpl })).resolves.toEqual({ status: 'revoked' });
        const [url, init] = fetchImpl.mock.calls[0];
        expect(url).toBe('https://oauth2.googleapis.com/revoke');
        expect(init.method).toBe('POST');
        expect(String(init.body)).toBe('token=rt');
    });

    it('accepts a token Google no longer knows', async () => {
        const fetchImpl = vi.fn(async () => ({ ok: false, status: 400, text: async () => '{"error":"invalid_token"}' }));
        await expect(revokeToken('rt', { fetchImpl })).resolves.toEqual({ status: 'already_invalid' });
    });

    it('throws on any other failure', async () => {
        const fetchImpl = vi.fn(async () => ({ ok: false, status: 503, text: async () => '' }));
        await expect(revokeToken('rt', { fetchImpl })).rejects.toThrow('503');
    });
});
