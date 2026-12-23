import process from 'node:process';
import dotenv from 'dotenv';
import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { deleteAccount, formatSummary } from '../api/_accountDeletion.js';

// Procedimento completo: docs/exclusao-de-conta.md
dotenv.config({ path: '.env.local' });
dotenv.config();

function readServiceAccount() {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
    if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT não foi definido.');
    const json = raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8');
    const account = JSON.parse(json);
    if (account.private_key) account.private_key = account.private_key.replace(/\\n/g, '\n');
    return account;
}

const args = process.argv.slice(2);
const target = args.find((arg) => !arg.startsWith('--'));
const confirm = args.includes('--yes');
const deleteComments = args.includes('--delete-comments');
const bucketName = args.find((arg) => arg.startsWith('--bucket='))?.slice('--bucket='.length)
    || process.env.FIREBASE_STORAGE_BUCKET
    || process.env.VITE_FIREBASE_STORAGE_BUCKET;

if (!target || args.includes('--help')) {
    console.log('Uso: npm run account:delete -- <uid-ou-email> [--yes] [--delete-comments] [--bucket=<nome>]');
    console.log('Sem --yes é só um DRY-RUN: lista o que seria apagado e não altera nada.');
    console.log('--delete-comments apaga os comentários aprovados do blog em vez de anonimizá-los.');
    console.log('Requer FIREBASE_SERVICE_ACCOUNT (JSON literal ou base64) e o bucket do Storage');
    console.log('(--bucket, FIREBASE_STORAGE_BUCKET ou VITE_FIREBASE_STORAGE_BUCKET).');
    process.exit(target ? 0 : 1);
}

try {
    if (!bucketName) throw new Error('Bucket do Storage não definido (--bucket=, FIREBASE_STORAGE_BUCKET ou VITE_FIREBASE_STORAGE_BUCKET).');
    const app = getApps()[0] || initializeApp({ credential: cert(readServiceAccount()) });
    const summary = await deleteAccount({
        auth: getAuth(app),
        db: getFirestore(app),
        bucket: getStorage(app).bucket(bucketName),
        target,
        confirm,
        deleteComments,
    });
    console.log(formatSummary(summary));
    if (summary.mode === 'delete' && !summary.complete) process.exit(1);
} catch (error) {
    console.error(`Erro: ${error.message}`);
    process.exit(1);
}
