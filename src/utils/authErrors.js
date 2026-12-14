/**
 * Maps Firebase Auth error codes to translated, actionable messages.
 *
 * Raw Firebase messages are English and leak implementation detail, so every
 * code a user can act on gets its own key under `auth.errors`. `mode` tells
 * whether the failure came from signing in or creating an account, because the
 * same code reads differently in each (e.g. a Google-only address).
 *
 * @param {unknown} err
 * @param {(key: string, fallback?: string) => string} t
 * @param {'signIn'|'signUp'|'reset'|'verify'} [mode]
 * @returns {string} empty string when the failure needs no message
 */
export function authErrorMessage(err, t, mode = 'signIn') {
    const code = err?.code || '';
    switch (code) {
        case 'auth/cancelled-popup-request':
        case 'auth/popup-closed-by-user':
            return '';
        case 'auth/popup-blocked':
            return t('auth.errors.popupBlocked', 'Seu navegador bloqueou a janela de login. Permita pop-ups ou tente novamente.');
        case 'auth/network-request-failed':
            return t('auth.errors.network', 'Falha de conexão. Verifique sua internet e tente novamente.');
        case 'auth/account-exists-with-different-credential':
            return t('auth.errors.accountExists', 'Já existe uma conta com este e-mail usando outro método de login.');
        case 'auth/invalid-email':
        case 'auth/missing-email':
            return t('auth.errors.invalidEmail', 'Digite um e-mail válido.');
        case 'auth/missing-password':
            return t('auth.errors.missingPassword', 'Digite sua senha.');
        case 'auth/weak-password':
        case 'auth/password-does-not-meet-requirements':
            return t('auth.errors.weakPassword', 'A senha precisa ter pelo menos 6 caracteres.');
        case 'auth/email-already-in-use':
            // With one-account-per-email, this is also what a Google/Apple
            // user sees when they try to create a password for the same address.
            return t('auth.errors.emailInUse', 'Este e-mail já está cadastrado. Se você entrou antes com Google ou Apple, use o mesmo botão acima; caso contrário, entre com sua senha ou use "Esqueci minha senha".');
        case 'auth/invalid-credential':
        case 'auth/invalid-login-credentials':
        case 'auth/wrong-password':
        case 'auth/user-not-found':
            // Email enumeration protection makes Firebase answer the same way
            // for a wrong password, an unknown address and a Google-only
            // account, so the message has to cover all three.
            return t('auth.errors.invalidCredential', 'E-mail ou senha incorretos. Se você criou sua conta com Google ou Apple, entre pelo botão correspondente acima.');
        case 'auth/user-disabled':
            return t('auth.errors.userDisabled', 'Esta conta foi desativada. Fale com o suporte.');
        case 'auth/too-many-requests':
            return t('auth.errors.tooManyRequests', 'Muitas tentativas seguidas. Aguarde alguns minutos e tente novamente.');
        case 'auth/operation-not-allowed':
            return t('auth.errors.operationNotAllowed', 'O login com e-mail e senha ainda não está disponível. Use Google ou Apple por enquanto.');
        case 'auth/requires-recent-login':
            return t('auth.errors.requiresRecentLogin', 'Por segurança, entre novamente e tente de novo.');
        default:
            if (mode === 'signUp') return t('auth.errors.signUpGeneric', 'Não foi possível criar sua conta. Tente novamente.');
            if (mode === 'reset') return t('auth.errors.resetGeneric', 'Não foi possível enviar o e-mail de redefinição. Tente novamente.');
            if (mode === 'verify') return t('auth.errors.verifyGeneric', 'Não foi possível enviar o e-mail de confirmação. Tente novamente.');
            return t('auth.errors.generic', 'Não foi possível entrar. Tente novamente.');
    }
}
