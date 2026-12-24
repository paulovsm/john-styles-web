import React, { useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Google, Facebook, Apple, DarkMode, LightMode, Visibility, VisibilityOff } from '@mui/icons-material';
import { useTheme } from '../contexts/ThemeContext';
import IconButton from '../components/common/IconButton';
import JohnSignature from '../components/common/JohnSignature';
import { useExperience } from '../experience/ExperienceContext';
import useDocumentMeta from '../hooks/useDocumentMeta';
import { authErrorMessage } from '../utils/authErrors';
import { afterSignIn, keepTryOn, readTryOnLink, storePagePath } from '../storefront/tryOnLink';

// Firebase's own minimum; checked here too so the user gets the message
// before a round trip.
export const MIN_PASSWORD_LENGTH = 6;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginPage() {
    const {
        loginWithGoogle,
        loginWithFacebook,
        loginWithApple,
        loginWithEmail,
        signUpWithEmail,
        resetPassword,
        currentUser,
        needsEmailVerification,
    } = useAuth();
    const navigate = useNavigate();
    const { search } = useLocation();
    // Set when the person is on the way from the store to the try-on.
    const storePiece = readTryOnLink(search);
    const { t } = useTranslation();
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [loading, setLoading] = useState(false);
    // 'signIn' | 'signUp' | 'reset'
    const [mode, setMode] = useState('signIn');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const { theme, toggleTheme } = useTheme();
    const experience = useExperience();

    useDocumentMeta({
        title: experience.isUniversal ? t('experienceV2.auth.metaTitle') : t('app.name'),
        description: experience.isUniversal ? t('experienceV2.auth.description') : t('app.tagline'),
        canonical: experience.isPreview ? '/teste-novo-app/login' : '/login',
    });

    React.useEffect(() => {
        if (currentUser) {
            navigate(needsEmailVerification ? keepTryOn('/verify-email', search) : afterSignIn(search), { replace: true });
        }
    }, [currentUser, needsEmailVerification, navigate, search]);

    function switchMode(next) {
        setMode(next);
        setError('');
        setNotice('');
    }

    function validateForm() {
        if (!EMAIL_PATTERN.test(email.trim())) {
            return t('auth.errors.invalidEmail', 'Digite um e-mail válido.');
        }
        if (mode === 'reset') return '';
        if (!password) {
            return t('auth.errors.missingPassword', 'Digite sua senha.');
        }
        if (mode === 'signUp' && password.length < MIN_PASSWORD_LENGTH) {
            return t('auth.errors.weakPassword', 'A senha precisa ter pelo menos 6 caracteres.');
        }
        return '';
    }

    async function handleEmailSubmit(event) {
        event.preventDefault();
        setError('');
        setNotice('');
        const invalid = validateForm();
        if (invalid) {
            setError(invalid);
            return;
        }
        setLoading(true);
        try {
            if (mode === 'reset') {
                await resetPassword(email);
                // Same answer whether or not the address has an account, so
                // the form can't be used to discover who is registered.
                setNotice(t('auth.email.resetSent', {
                    email: email.trim(),
                    defaultValue: 'Se existir uma conta com {{email}}, enviamos um link para redefinir a senha. Confira também o spam.',
                }));
            } else if (mode === 'signUp') {
                // The auth-state effect above moves the new account on to
                // /verify-email.
                await signUpWithEmail(email, password);
            } else {
                await loginWithEmail(email, password);
            }
        } catch (err) {
            if (mode === 'reset' && (err?.code === 'auth/user-not-found')) {
                setNotice(t('auth.email.resetSent', {
                    email: email.trim(),
                    defaultValue: 'Se existir uma conta com {{email}}, enviamos um link para redefinir a senha. Confira também o spam.',
                }));
            } else {
                console.error(err);
                setError(authErrorMessage(err, t, mode));
            }
        } finally {
            setLoading(false);
        }
    }

    async function handleLogin(providerMethod) {
        try {
            setError('');
            setNotice('');
            setLoading(true);
            await providerMethod();
            // In an in-app webview this is a redirect: the browser navigates
            // away and the session is picked up by getRedirectResult /
            // onAuthStateChanged instead.
            navigate(afterSignIn(search), { replace: true });
        } catch (err) {
            console.error(err);
            // Raw Firebase messages are English and unhelpful; map the ones a
            // user can actually act on, and never treat a self-cancelled popup
            // as a failure.
            setError(authErrorMessage(err, t, 'signIn'));
        } finally {
            setLoading(false);
        }
    }

    return (
        <main id="main-content" tabIndex={-1} className="login-page relative min-h-screen flex items-center justify-center bg-white-off px-4 sm:px-6 lg:px-8">
            <IconButton
                label={t('common.toggleTheme', 'Alternar tema')}
                onClick={toggleTheme}
                className="absolute right-4 top-4 bg-white-pure shadow-sm"
            >
                {theme === 'dark' ? <LightMode /> : <DarkMode />}
            </IconButton>
            <div className={`max-w-md w-full space-y-8 bg-white-pure p-6 sm:p-10 border border-grey-light ${experience.isUniversal ? 'rounded-lg' : 'rounded-xl shadow-lg'}`}>
                <div className="text-center">
                    {experience.isPreview && (
                        <span className="inline-flex rounded-full border border-control-border px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-brand-gold-dark">
                            {t('experienceV2.previewBadge')}
                        </span>
                    )}
                    {experience.isUniversal && (
                        <JohnSignature className="mt-6 justify-center text-left" />
                    )}
                    <h1 className="mt-6 text-2xl sm:text-3xl font-serif font-bold text-brand-navy">
                        {storePiece ? t('tryOn.store.signInTitle') : experience.isUniversal ? t('experienceV2.auth.title') : t('app.name')}
                    </h1>
                    <p className="mt-2 text-sm text-grey-medium">
                        {storePiece ? t('tryOn.store.signInDescription') : experience.isUniversal ? t('experienceV2.auth.description') : t('app.tagline')}
                    </p>
                    {storePiece && (
                        <Link to={storePagePath(storePiece)} className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold text-brand-navy underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy">
                            {t('tryOn.store.backToStore')}
                        </Link>
                    )}
                </div>

                {error && (
                    <div className="bg-status-error/10 border border-status-error text-status-error-content px-4 py-3 rounded relative" role="alert">
                        <span className="block sm:inline">{error}</span>
                    </div>
                )}

                {notice && (
                    <div className="bg-brand-gold/10 border border-brand-gold text-grey-dark px-4 py-3 rounded" role="status">
                        {notice}
                    </div>
                )}

                {loading && (
                    <p className="text-center text-sm text-grey-medium" role="status">
                        {mode === 'signUp' ? t('auth.email.creatingAccount', 'Criando conta...') : mode === 'reset' ? t('auth.email.sending', 'Enviando...') : t('auth.signingIn', 'Entrando...')}
                    </p>
                )}

                <div className="mt-8 space-y-4">
                    <button
                        onClick={() => handleLogin(loginWithGoogle)}
                        disabled={loading}
                        className={`group relative w-full flex justify-center items-center min-h-[48px] py-3 px-4 border border-control-border text-sm font-semibold text-grey-dark bg-white-pure hover:bg-grey-light active:bg-grey-light disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-brand-navy transition-colors ${experience.isUniversal ? 'rounded' : 'rounded-full'}`}
                    >
                        <span className="absolute left-0 inset-y-0 flex items-center pl-3">
                            <Google className="h-5 w-5 text-grey-medium group-hover:text-brand-navy" />
                        </span>
                        {t('auth.signInWith', { provider: 'Google' })}
                    </button>

                    <button
                        onClick={() => handleLogin(loginWithFacebook)}
                        disabled={loading}
                        className={`group relative w-full flex justify-center items-center min-h-[48px] py-3 px-4 border border-control-border text-sm font-semibold text-grey-dark bg-white-pure hover:bg-grey-light active:bg-grey-light disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-brand-navy transition-colors ${experience.isUniversal ? 'rounded' : 'rounded-full'}`}
                    >
                        <span className="absolute left-0 inset-y-0 flex items-center pl-3">
                            <Facebook className="h-5 w-5 text-blue-600" />
                        </span>
                        {t('auth.signInWith', { provider: 'Facebook' })}
                    </button>

                    <button
                        onClick={() => handleLogin(loginWithApple)}
                        disabled={loading}
                        className={`group relative w-full flex justify-center items-center min-h-[48px] py-3 px-4 border border-control-border text-sm font-semibold text-grey-dark bg-white-pure hover:bg-grey-light active:bg-grey-light disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-brand-navy transition-colors ${experience.isUniversal ? 'rounded' : 'rounded-full'}`}
                    >
                        <span className="absolute left-0 inset-y-0 flex items-center pl-3">
                            {/* Theme-aware: a hard-coded black mark is invisible on the dark surface. */}
                            <Apple className="h-5 w-5 text-brand-navy" />
                        </span>
                        {t('auth.signInWith', { provider: 'Apple' })}
                    </button>
                </div>

                <div className="flex items-center gap-3" aria-hidden="true">
                    <span className="h-px flex-1 bg-grey-light" />
                    <span className="text-xs uppercase tracking-widest text-grey-medium">{t('auth.email.or', 'ou')}</span>
                    <span className="h-px flex-1 bg-grey-light" />
                </div>

                <form onSubmit={handleEmailSubmit} noValidate className="space-y-4">
                    {mode === 'reset' ? (
                        <div>
                            <h2 className="text-lg font-serif font-bold text-brand-navy">{t('auth.email.resetTitle', 'Redefinir senha')}</h2>
                            <p className="mt-1 text-sm text-grey-medium">{t('auth.email.resetDescription', 'Informe o e-mail da sua conta e enviaremos um link para criar uma nova senha.')}</p>
                        </div>
                    ) : (
                        <div role="tablist" aria-label={t('auth.email.modeLabel', 'Entrar ou criar conta')} className={`grid grid-cols-2 gap-1 p-1 bg-grey-light/60 ${experience.isUniversal ? 'rounded' : 'rounded-full'}`}>
                            {['signIn', 'signUp'].map((m) => (
                                <button
                                    key={m}
                                    type="button"
                                    role="tab"
                                    aria-selected={mode === m}
                                    onClick={() => switchMode(m)}
                                    className={`min-h-11 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy ${experience.isUniversal ? 'rounded' : 'rounded-full'} ${mode === m ? 'bg-white-pure text-brand-navy shadow-sm' : 'text-grey-medium hover:text-brand-navy'}`}
                                >
                                    {m === 'signIn' ? t('auth.email.signInTab', 'Entrar') : t('auth.email.signUpTab', 'Criar conta')}
                                </button>
                            ))}
                        </div>
                    )}

                    <div>
                        <label htmlFor="login-email" className="block text-sm font-medium text-grey-dark">{t('auth.email.emailLabel', 'E-mail')}</label>
                        <input
                            id="login-email"
                            type="email"
                            inputMode="email"
                            autoComplete="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            disabled={loading}
                            className="theme-control mt-1 w-full min-h-11 px-3 py-2 border border-control-border rounded-lg bg-white-pure text-grey-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy"
                        />
                    </div>

                    {mode !== 'reset' && (
                        <div>
                            <div className="flex items-center justify-between">
                                <label htmlFor="login-password" className="block text-sm font-medium text-grey-dark">{t('auth.email.passwordLabel', 'Senha')}</label>
                                {mode === 'signIn' && (
                                    <button type="button" onClick={() => switchMode('reset')} className="inline-flex min-h-11 items-center text-sm text-brand-gold-dark hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy">
                                        {t('auth.email.forgotPassword', 'Esqueci minha senha')}
                                    </button>
                                )}
                            </div>
                            <div className="relative mt-1">
                                <input
                                    id="login-password"
                                    type={showPassword ? 'text' : 'password'}
                                    autoComplete={mode === 'signUp' ? 'new-password' : 'current-password'}
                                    minLength={mode === 'signUp' ? MIN_PASSWORD_LENGTH : undefined}
                                    aria-describedby={mode === 'signUp' ? 'login-password-hint' : undefined}
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    disabled={loading}
                                    className="theme-control w-full min-h-11 pl-3 pr-12 py-2 border border-control-border rounded-lg bg-white-pure text-grey-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword((v) => !v)}
                                    aria-label={showPassword ? t('auth.email.hidePassword', 'Ocultar senha') : t('auth.email.showPassword', 'Mostrar senha')}
                                    aria-pressed={showPassword}
                                    className="absolute inset-y-0 right-0 grid w-11 place-items-center text-grey-medium hover:text-brand-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy rounded-r-lg"
                                >
                                    {showPassword ? <VisibilityOff fontSize="small" /> : <Visibility fontSize="small" />}
                                </button>
                            </div>
                            {mode === 'signUp' && (
                                <p id="login-password-hint" className="mt-1 text-xs text-grey-medium">{t('auth.email.passwordHint', 'Mínimo de 6 caracteres.')}</p>
                            )}
                        </div>
                    )}

                    <button
                        type="submit"
                        disabled={loading}
                        className={`w-full flex justify-center items-center min-h-[48px] py-3 px-4 text-sm font-semibold bg-brand-navy text-white-pure hover:bg-opacity-90 disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-brand-navy transition-colors ${experience.isUniversal ? 'rounded' : 'rounded-full'}`}
                    >
                        {mode === 'signUp'
                            ? t('auth.email.submitSignUp', 'Criar conta')
                            : mode === 'reset'
                                ? t('auth.email.resetSubmit', 'Enviar link')
                                : t('auth.email.submitSignIn', 'Entrar com e-mail')}
                    </button>

                    {mode === 'reset' && (
                        <div className="text-center">
                            <button type="button" onClick={() => switchMode('signIn')} className="inline-flex min-h-11 items-center text-sm text-grey-medium underline hover:text-brand-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy">
                                {t('auth.email.backToSignIn', 'Voltar para o login')}
                            </button>
                        </div>
                    )}
                </form>

                <div className="text-center mt-4">
                    <p className="text-sm text-grey-medium">
                        {t('auth.legalPrefix', 'Ao entrar, você concorda com nossa')}{' '}
                        <Link to="/privacy" className="inline-flex min-h-11 items-center underline hover:text-brand-navy">
                            {t('footer.privacy', 'Política de Privacidade')}
                        </Link>.
                    </p>
                </div>
            </div>
        </main>
    );
}
