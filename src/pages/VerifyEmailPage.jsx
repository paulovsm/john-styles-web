import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { MarkEmailUnread } from '@mui/icons-material';
import { useAuth } from '../contexts/AuthContext';
import { useExperience } from '../experience/ExperienceContext';
import useDocumentMeta from '../hooks/useDocumentMeta';
import { authErrorMessage } from '../utils/authErrors';
import { afterSignIn, keepTryOn, readTryOnLink } from '../storefront/tryOnLink';

// Firebase throttles verification emails; a short client-side cooldown keeps
// impatient double taps from turning into auth/too-many-requests.
export const RESEND_COOLDOWN_SECONDS = 60;

/**
 * Shown to email/password accounts until they confirm their address. The link
 * is opened in the mail app (often another tab or device), so the page checks
 * again whenever it regains focus, and offers a manual check and a resend.
 */
export default function VerifyEmailPage() {
    const {
        currentUser,
        needsEmailVerification,
        verificationSendError,
        verificationSentAt,
        sendVerificationEmail,
        refreshEmailVerification,
        logout,
    } = useAuth();
    const navigate = useNavigate();
    const { search } = useLocation();
    const { t } = useTranslation();
    const experience = useExperience();

    const [now, setNow] = useState(() => Date.now());
    const [sending, setSending] = useState(false);
    const [checking, setChecking] = useState(false);
    const [notice, setNotice] = useState('');
    const [error, setError] = useState('');
    // Only one background re-check at a time: focus and visibilitychange fire
    // together when the user comes back to the tab.
    const silentCheckInFlight = useRef(false);

    // The sign-up email is sent after this page has usually already opened, so
    // its failure is read from the context on every render, not just at mount.
    // A successful resend clears verificationSendError in the context.
    const shownError = error || (verificationSendError
        ? t('auth.verify.sendFailed', 'Não conseguimos enviar o e-mail de confirmação. Toque em "Reenviar e-mail".')
        : '');

    // Counted from when the last email went out — the sign-up one included —
    // so the button is held right after sign-up, not only after a resend.
    const cooldown = verificationSentAt
        ? Math.min(RESEND_COOLDOWN_SECONDS, Math.max(0, Math.ceil((verificationSentAt + RESEND_COOLDOWN_SECONDS * 1000 - now) / 1000)))
        : 0;

    useDocumentMeta({
        title: t('auth.verify.metaTitle', 'Confirme seu e-mail'),
        description: t('auth.verify.title', 'Confirme seu e-mail'),
        canonical: experience.isPreview ? '/teste-novo-app/verify-email' : '/verify-email',
    });

    useEffect(() => {
        if (!verificationSentAt) return undefined;
        const endsAt = verificationSentAt + RESEND_COOLDOWN_SECONDS * 1000;
        const tick = () => {
            const current = Date.now();
            setNow(current);
            if (current >= endsAt) clearInterval(id);
        };
        const id = setInterval(tick, 1000);
        return () => clearInterval(id);
    }, [verificationSentAt]);

    const check = useCallback(async ({ silent = false } = {}) => {
        if (silent) {
            if (silentCheckInFlight.current) return;
            silentCheckInFlight.current = true;
        } else {
            setChecking(true);
            setNotice('');
            setError('');
        }
        try {
            const verified = await refreshEmailVerification();
            if (verified) {
                navigate(afterSignIn(search), { replace: true });
            } else if (!silent) {
                setNotice(t('auth.verify.notYet', 'Ainda não identificamos a confirmação. Abra o link do e-mail e tente de novo.'));
            }
        } catch (err) {
            if (!silent) setError(authErrorMessage(err, t, 'verify'));
        } finally {
            if (silent) silentCheckInFlight.current = false;
            else setChecking(false);
        }
    }, [refreshEmailVerification, navigate, search, t]);

    // Coming back from the mail app is the moment the link was most likely opened.
    useEffect(() => {
        const onVisible = () => {
            if (document.visibilityState === 'visible') check({ silent: true });
        };
        window.addEventListener('focus', onVisible);
        document.addEventListener('visibilitychange', onVisible);
        return () => {
            window.removeEventListener('focus', onVisible);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, [check]);

    if (!currentUser) return <Navigate to={keepTryOn('/login', search)} replace />;
    if (!needsEmailVerification) return <Navigate to={afterSignIn(search)} replace />;

    async function resend() {
        setSending(true);
        setNotice('');
        setError('');
        try {
            await sendVerificationEmail();
            setNotice(t('auth.verify.resent', 'E-mail reenviado. Confira sua caixa de entrada e o spam.'));
        } catch (err) {
            setError(authErrorMessage(err, t, 'verify'));
        } finally {
            setSending(false);
        }
    }

    async function switchAccount() {
        await logout();
        navigate(keepTryOn('/login', search), { replace: true });
    }

    const rounded = experience.isUniversal ? 'rounded' : 'rounded-full';
    const buttonBase = `w-full flex justify-center items-center min-h-[48px] py-3 px-4 text-sm font-semibold disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-brand-navy transition-colors ${rounded}`;

    return (
        <main id="main-content" tabIndex={-1} className="relative min-h-screen flex items-center justify-center bg-white-off px-4 sm:px-6 lg:px-8">
            <div className={`max-w-md w-full space-y-6 bg-white-pure p-6 sm:p-10 border border-grey-light ${experience.isUniversal ? 'rounded-lg' : 'rounded-xl shadow-lg'}`}>
                <div className="text-center">
                    <MarkEmailUnread className="text-brand-gold-dark" style={{ fontSize: 48 }} aria-hidden="true" />
                    <h1 className="mt-4 text-2xl font-serif font-bold text-brand-navy">
                        {t('auth.verify.title', 'Confirme seu e-mail')}
                    </h1>
                    <p className="mt-3 text-sm text-grey-medium">
                        {t('auth.verify.description', { email: currentUser.email, defaultValue: 'Enviamos um link de confirmação para {{email}}. Abra o e-mail e toque no link para ativar sua conta.' })}
                    </p>
                    <p className="mt-2 text-xs text-grey-medium">
                        {t('auth.verify.spamHint', 'Não encontrou? Confira as pastas de spam e promoções.')}
                    </p>
                    {readTryOnLink(search) && (
                        <p className="mt-3 text-sm text-grey-dark">{t('tryOn.store.verifyEmail')}</p>
                    )}
                </div>

                {shownError && (
                    <div className="bg-status-error/10 border border-status-error text-status-error-content px-4 py-3 rounded" role="alert">
                        {shownError}
                    </div>
                )}
                {notice && (
                    <p className="text-center text-sm text-grey-dark" role="status">{notice}</p>
                )}

                <div className="space-y-3">
                    <button
                        type="button"
                        onClick={() => check()}
                        disabled={checking}
                        className={`${buttonBase} bg-brand-navy text-white-pure hover:bg-opacity-90`}
                    >
                        {checking ? t('auth.verify.checking', 'Verificando...') : t('auth.verify.checkButton', 'Já confirmei')}
                    </button>
                    <button
                        type="button"
                        onClick={resend}
                        disabled={sending || cooldown > 0}
                        className={`${buttonBase} border border-control-border text-grey-dark bg-white-pure hover:bg-grey-light`}
                    >
                        {sending
                            ? t('auth.email.sending', 'Enviando...')
                            : cooldown > 0
                                ? t('auth.verify.resendIn', { seconds: cooldown, defaultValue: 'Reenviar em {{seconds}}s' })
                                : t('auth.verify.resend', 'Reenviar e-mail')}
                    </button>
                </div>

                <div className="text-center">
                    <button
                        type="button"
                        onClick={switchAccount}
                        className="inline-flex min-h-11 items-center text-sm text-grey-medium underline hover:text-brand-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy"
                    >
                        {t('auth.verify.useOtherAccount', 'Usar outra conta')}
                    </button>
                </div>
            </div>
        </main>
    );
}
