/**
 * Account deletion (LGPD / privacy policy, "Retenção e exclusão").
 *
 * The operator runs this through scripts/delete-account.mjs when a user asks,
 * by e-mail, for the account to be deleted. Step-by-step guide:
 * docs/exclusao-de-conta.md.
 *
 * The Admin SDK handles (auth, db, bucket) and the Google revocation call are
 * injected so the whole flow can be tested without Firebase.
 *
 * Order matters:
 *  1. revoke the Google Calendar refresh token (needs users/{uid}/private);
 *  2. Storage files under users/{uid}/;
 *  3. public blog comments sent with the user's e-mail (anonymized);
 *  4. the user's e-mail in the admin audit log (pseudonymized);
 *  5. users/{uid} and every subcollection (recursiveDelete);
 *  6. the Firebase Auth user — last, and only when nothing above failed, so a
 *     second run can still resolve the e-mail and finish the job.
 * A failed revocation is reported but does not block the deletion.
 */
import { revokeToken as defaultRevokeToken } from './_googleOAuth.js';

export const USERS_COLLECTION = 'users';
export const CALENDAR_DOC_ID = 'googleCalendar';
export const BLOG_COMMENTS_COLLECTION = 'blogComments';
export const BLOG_ADMIN_AUDIT_COLLECTION = 'blogAdminAudit';
export const BLOG_POSTS_COLLECTION = 'blogPosts';
export const ANONYMIZED_AUTHOR = 'Leitor anônimo';

const BATCH_SIZE = 400;

export const userStoragePrefix = (uid) => `users/${uid}/`;
export const blogStoragePrefix = (uid) => `blog/${uid}/`;

function isUserNotFound(error) {
    return error?.code === 'auth/user-not-found';
}

function message(error) {
    if (Array.isArray(error)) return error.map(message).join('; ');
    return error?.message || String(error);
}

/**
 * Resolves a uid or an e-mail to the account. A user already gone from Auth is
 * not an error: with a uid the leftovers can still be cleaned up.
 */
export async function resolveAccount(auth, target) {
    const value = String(target || '').trim();
    if (!value) throw new Error('Informe o uid ou o e-mail do usuário.');
    const byEmail = value.includes('@');
    try {
        const user = byEmail ? await auth.getUserByEmail(value) : await auth.getUser(value);
        return { uid: user.uid, email: user.email ? user.email.toLowerCase() : null, inAuth: true };
    } catch (error) {
        if (!isUserNotFound(error)) throw error;
        return byEmail
            ? { uid: null, email: value.toLowerCase(), inAuth: false }
            : { uid: value, email: null, inAuth: false };
    }
}

async function countCollection(collection) {
    const snapshot = await collection.count().get();
    return snapshot.data().count;
}

/** Reads everything the account owns. The refresh token stays out of the result. */
export async function collectInventory({ db, bucket, uid, email }) {
    const inventory = {
        userDocExists: false,
        subcollections: {},
        storageFiles: 0,
        calendarConnected: false,
        comments: { approved: [], other: [] },
        auditEntries: 0,
        retained: { blogMediaFiles: 0, blogPosts: 0 },
    };
    const secrets = { refreshToken: null, commentRefs: [], auditRefs: [] };

    if (uid) {
        const userRef = db.doc(`${USERS_COLLECTION}/${uid}`);
        const [userSnap, collections, calendarSnap, [files], [blogFiles], auditSnap, blogPosts] = await Promise.all([
            userRef.get(),
            userRef.listCollections(),
            db.doc(`${USERS_COLLECTION}/${uid}/private/${CALENDAR_DOC_ID}`).get(),
            bucket.getFiles({ prefix: userStoragePrefix(uid) }),
            bucket.getFiles({ prefix: blogStoragePrefix(uid) }),
            db.collection(BLOG_ADMIN_AUDIT_COLLECTION).where('targetUid', '==', uid).get(),
            countCollection(db.collection(BLOG_POSTS_COLLECTION).where('createdBy', '==', uid)),
        ]);
        inventory.userDocExists = userSnap.exists;
        for (const collection of collections) {
            inventory.subcollections[collection.id] = await countCollection(collection);
        }
        secrets.refreshToken = calendarSnap.exists ? calendarSnap.data().refreshToken || null : null;
        inventory.calendarConnected = Boolean(secrets.refreshToken);
        inventory.storageFiles = files.length;
        inventory.retained.blogMediaFiles = blogFiles.length;
        inventory.retained.blogPosts = blogPosts;
        secrets.auditRefs = auditSnap.docs.filter((doc) => doc.data().targetEmail).map((doc) => doc.ref);
        inventory.auditEntries = secrets.auditRefs.length;
    }

    if (email) {
        const snapshot = await db.collection(BLOG_COMMENTS_COLLECTION).where('email', '==', email).get();
        for (const doc of snapshot.docs) {
            const data = doc.data();
            const entry = { id: doc.id, postSlug: data.postSlug || null, status: data.status || null };
            (data.status === 'approved' ? inventory.comments.approved : inventory.comments.other).push(entry);
            secrets.commentRefs.push({ ref: doc.ref, status: data.status });
        }
    }

    return { inventory, secrets };
}

async function commitInBatches(db, items, apply) {
    for (let start = 0; start < items.length; start += BATCH_SIZE) {
        const batch = db.batch();
        for (const item of items.slice(start, start + BATCH_SIZE)) apply(batch, item);
        await batch.commit();
    }
}

function hasUserData(inventory) {
    return inventory.userDocExists || Object.keys(inventory.subcollections).length > 0;
}

/**
 * Plans (dry run, the default) or performs the deletion.
 *
 * @param {object} options
 * @param {object} options.auth     firebase-admin Auth
 * @param {object} options.db       firebase-admin Firestore
 * @param {object} options.bucket   firebase-admin Storage bucket
 * @param {string} options.target   uid or e-mail
 * @param {boolean} [options.confirm]        false = dry run (nothing is written)
 * @param {boolean} [options.deleteComments] delete approved comments instead of anonymizing them
 * @param {(token: string) => Promise<{status: string}>} [options.revokeToken]
 * @param {() => Date} [options.now]
 */
export async function deleteAccount({
    auth,
    db,
    bucket,
    target,
    confirm = false,
    deleteComments = false,
    revokeToken = defaultRevokeToken,
    now = () => new Date(),
}) {
    const account = await resolveAccount(auth, target);
    const { uid, email } = account;
    const summary = {
        mode: confirm ? 'delete' : 'dry-run',
        target,
        ...account,
        inventory: null,
        steps: [],
        warnings: [],
        errors: [],
        complete: false,
    };

    if (!uid) {
        summary.warnings.push(
            'Nenhum usuário com esse e-mail no Firebase Auth. Sem o uid não dá para limpar Firestore e Storage: '
            + 'se a conta já foi excluída, só os comentários do blog com esse e-mail são tratados.'
        );
    }
    if (!email) {
        summary.warnings.push('E-mail desconhecido (usuário fora do Auth): comentários do blog não foram verificados.');
    }

    const { inventory, secrets } = await collectInventory({ db, bucket, uid, email });
    summary.inventory = inventory;
    if (!confirm) return summary;

    const record = (step, status, detail) => {
        summary.steps.push({ step, status, detail });
        if (status === 'failed') summary.errors.push(`${step}: ${detail}`);
    };

    // 1. Google Calendar: revoke before users/{uid}/private (where the token lives) goes away.
    if (secrets.refreshToken) {
        try {
            const result = await revokeToken(secrets.refreshToken);
            record('calendarRevoke', 'ok', result?.status === 'already_invalid'
                ? 'token já estava inválido na Google'
                : 'refresh token revogado na Google');
        } catch (error) {
            // Not blocking: the token is deleted below anyway, so nobody can use it.
            summary.steps.push({ step: 'calendarRevoke', status: 'warning', detail: message(error) });
            summary.warnings.push(
                `Falha ao revogar o token da Google Agenda (${message(error)}). A exclusão seguiu; peça ao usuário `
                + 'para remover o acesso em https://myaccount.google.com/permissions.'
            );
        }
    } else {
        record('calendarRevoke', 'skipped', 'agenda não conectada');
    }

    // 2. Storage: wardrobe, gallery, model photo, look-history images...
    if (uid && inventory.storageFiles > 0) {
        try {
            await bucket.deleteFiles({ prefix: userStoragePrefix(uid), force: true });
            record('storage', 'ok', `${inventory.storageFiles} arquivo(s) em ${userStoragePrefix(uid)}`);
        } catch (error) {
            record('storage', 'failed', message(error));
        }
    } else {
        record('storage', 'skipped', 'nenhum arquivo');
    }

    // 3. Blog comments sent with the user's e-mail (they are not tied to the uid).
    if (secrets.commentRefs.length > 0) {
        try {
            const at = now();
            await commitInBatches(db, secrets.commentRefs, (batch, { ref, status }) => {
                if (deleteComments || status !== 'approved') batch.delete(ref);
                else batch.update(ref, { authorName: ANONYMIZED_AUTHOR, email: null, anonymizedAt: at, updatedAt: at });
            });
            const anonymized = deleteComments ? 0 : inventory.comments.approved.length;
            const removed = secrets.commentRefs.length - anonymized;
            record('blogComments', 'ok', `${anonymized} anonimizado(s), ${removed} apagado(s)`);
        } catch (error) {
            record('blogComments', 'failed', message(error));
        }
    } else {
        record('blogComments', 'skipped', 'nenhum comentário');
    }

    // 4. Admin audit log: keep the security record, drop the e-mail.
    if (secrets.auditRefs.length > 0) {
        try {
            await commitInBatches(db, secrets.auditRefs, (batch, ref) => batch.update(ref, { targetEmail: null }));
            record('adminAudit', 'ok', `e-mail removido de ${secrets.auditRefs.length} registro(s)`);
        } catch (error) {
            record('adminAudit', 'failed', message(error));
        }
    } else {
        record('adminAudit', 'skipped', 'nenhum registro');
    }

    // 5. Firestore: users/{uid} + data, wardrobe, gallery, outfits, historyEvents, private...
    if (uid && hasUserData(inventory)) {
        try {
            await db.recursiveDelete(db.doc(`${USERS_COLLECTION}/${uid}`));
            record('firestore', 'ok', `users/${uid} e subcoleções: ${Object.keys(inventory.subcollections).join(', ') || 'nenhuma'}`);
        } catch (error) {
            record('firestore', 'failed', message(error));
        }
    } else {
        record('firestore', 'skipped', 'nenhum documento');
    }

    // 6. Auth, last. Skipped after a failure so the e-mail still resolves on the next run.
    if (!uid || !account.inAuth) {
        record('auth', 'skipped', 'usuário não existe no Firebase Auth');
    } else if (summary.errors.length > 0) {
        record('auth', 'skipped', 'mantido por causa das falhas acima; rode de novo para concluir');
    } else {
        try {
            await auth.deleteUser(uid);
            record('auth', 'ok', 'usuário removido do Firebase Auth');
        } catch (error) {
            if (isUserNotFound(error)) record('auth', 'ok', 'usuário já não existia no Firebase Auth');
            else record('auth', 'failed', message(error));
        }
    }

    summary.complete = summary.errors.length === 0;
    return summary;
}

const STEP_LABELS = {
    calendarRevoke: 'Revogação da Google Agenda',
    storage: 'Storage',
    blogComments: 'Comentários do blog',
    adminAudit: 'Auditoria de admins',
    firestore: 'Firestore',
    auth: 'Firebase Auth',
};

/** Human-readable report printed by the script. */
export function formatSummary(summary) {
    const { inventory } = summary;
    const lines = [];
    lines.push(summary.mode === 'dry-run'
        ? '== DRY-RUN: nada foi apagado. Rode de novo com --yes para excluir. =='
        : '== EXCLUSÃO DE CONTA ==');
    lines.push(`Alvo: ${summary.target}`);
    lines.push(`uid: ${summary.uid || '(desconhecido)'} | e-mail: ${summary.email || '(desconhecido)'} | no Auth: ${summary.inAuth ? 'sim' : 'não'}`);
    lines.push('');
    lines.push(summary.mode === 'dry-run' ? 'Seria apagado:' : 'Encontrado antes da exclusão:');
    if (summary.uid) {
        lines.push(`  Firestore users/${summary.uid}: documento ${inventory.userDocExists ? 'existe' : 'não existe'}`);
        const entries = Object.entries(inventory.subcollections);
        if (entries.length === 0) lines.push('    (nenhuma subcoleção)');
        for (const [name, count] of entries) lines.push(`    ${name}: ${count} documento(s)`);
        lines.push(`  Storage ${userStoragePrefix(summary.uid)}: ${inventory.storageFiles} arquivo(s)`);
        lines.push(`  Google Agenda: ${inventory.calendarConnected ? 'conectada (o token será revogado)' : 'não conectada'}`);
        lines.push(`  Auditoria de admins (blogAdminAudit) com o e-mail: ${inventory.auditEntries} registro(s) (o e-mail é removido)`);
    }
    const { approved, other } = inventory.comments;
    lines.push(`  Comentários do blog com o e-mail: ${approved.length} aprovado(s), ${other.length} pendente(s)/rejeitado(s)`);
    for (const comment of [...approved, ...other]) {
        lines.push(`    - ${comment.id} (${comment.status}) em /blog/${comment.postSlug}`);
    }
    if (summary.uid) {
        lines.push('');
        lines.push('Mantido (conteúdo editorial do site, não dado pessoal do usuário):');
        lines.push(`  Storage ${blogStoragePrefix(summary.uid)}: ${inventory.retained.blogMediaFiles} arquivo(s)`);
        lines.push(`  Posts do blog criados por este uid: ${inventory.retained.blogPosts}`);
    }

    if (summary.steps.length > 0) {
        lines.push('');
        lines.push('Etapas:');
        for (const { step, status, detail } of summary.steps) {
            lines.push(`  [${status}] ${STEP_LABELS[step] || step}: ${detail}`);
        }
    }
    if (summary.warnings.length > 0) {
        lines.push('');
        lines.push('Avisos:');
        for (const warning of summary.warnings) lines.push(`  - ${warning}`);
    }
    if (summary.errors.length > 0) {
        lines.push('');
        lines.push('Erros (rode o comando de novo para concluir; ele é idempotente):');
        for (const error of summary.errors) lines.push(`  - ${error}`);
    }
    if (summary.mode === 'delete') {
        lines.push('');
        lines.push(summary.complete ? 'Resultado: exclusão concluída.' : 'Resultado: exclusão INCOMPLETA.');
    }
    return lines.join('\n');
}
