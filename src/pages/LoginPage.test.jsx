import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LoginPage from './LoginPage';

const navigate = vi.fn();
const auth = vi.hoisted(() => ({}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key, opt) => {
            if (typeof opt === 'string') return opt;
            if (opt?.defaultValue) return opt.defaultValue.replace(/\{\{(\w+)\}\}/g, (_, k) => opt[k]);
            return key;
        },
        i18n: { language: 'pt' },
    }),
}));
vi.mock('react-router-dom', () => ({
    useNavigate: () => navigate,
    useLocation: () => ({ search: '' }),
    Link: ({ children, to, ...rest }) => <a href={to} {...rest}>{children}</a>,
}));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../contexts/ThemeContext', () => ({ useTheme: () => ({ theme: 'light', toggleTheme: vi.fn() }) }));
vi.mock('../experience/ExperienceContext', () => ({
    useExperience: () => ({ isUniversal: true, isPreview: false }),
}));
vi.mock('../hooks/useDocumentMeta', () => ({ default: () => {} }));

const firebaseError = (code) => Object.assign(new Error(code), { code });

describe('LoginPage email and password', () => {
    beforeEach(() => {
        navigate.mockClear();
        Object.assign(auth, {
            currentUser: null,
            needsEmailVerification: false,
            loginWithGoogle: vi.fn(),
            loginWithFacebook: vi.fn(),
            loginWithApple: vi.fn(),
            loginWithEmail: vi.fn().mockResolvedValue({}),
            signUpWithEmail: vi.fn().mockResolvedValue({ verificationError: null }),
            resetPassword: vi.fn().mockResolvedValue(),
        });
        vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    it('keeps the social buttons next to the email form', () => {
        render(<LoginPage />);
        expect(screen.getAllByRole('button', { name: 'auth.signInWith' })).toHaveLength(3);
        expect(screen.getByLabelText('E-mail')).toBeInTheDocument();
        expect(screen.getByRole('tab', { name: 'Entrar', selected: true })).toBeInTheDocument();
    });

    it('signs in with email and password', async () => {
        const user = userEvent.setup();
        render(<LoginPage />);

        await user.type(screen.getByLabelText('E-mail'), 'ana@example.com');
        await user.type(screen.getByLabelText('Senha'), 'secret1');
        await user.click(screen.getByRole('button', { name: 'Entrar com e-mail' }));

        expect(auth.loginWithEmail).toHaveBeenCalledWith('ana@example.com', 'secret1');
    });

    it('validates the form before calling Firebase', async () => {
        const user = userEvent.setup();
        render(<LoginPage />);

        await user.type(screen.getByLabelText('E-mail'), 'not-an-email');
        await user.click(screen.getByRole('button', { name: 'Entrar com e-mail' }));
        expect(screen.getByRole('alert')).toHaveTextContent('Digite um e-mail válido.');

        await user.click(screen.getByRole('tab', { name: 'Criar conta' }));
        await user.clear(screen.getByLabelText('E-mail'));
        await user.type(screen.getByLabelText('E-mail'), 'ana@example.com');
        await user.type(screen.getByLabelText('Senha'), '123');
        await user.click(screen.getByRole('button', { name: 'Criar conta' }));
        expect(screen.getByRole('alert')).toHaveTextContent('A senha precisa ter pelo menos 6 caracteres.');

        expect(auth.loginWithEmail).not.toHaveBeenCalled();
        expect(auth.signUpWithEmail).not.toHaveBeenCalled();
    });

    it('creates an account from the "Criar conta" tab', async () => {
        const user = userEvent.setup();
        render(<LoginPage />);

        await user.click(screen.getByRole('tab', { name: 'Criar conta' }));
        await user.type(screen.getByLabelText('E-mail'), 'ana@example.com');
        await user.type(screen.getByLabelText('Senha'), 'secret1');
        await user.click(screen.getByRole('button', { name: 'Criar conta' }));

        expect(auth.signUpWithEmail).toHaveBeenCalledWith('ana@example.com', 'secret1');
    });

    it('explains an address that already belongs to a Google account', async () => {
        auth.signUpWithEmail.mockRejectedValue(firebaseError('auth/email-already-in-use'));
        const user = userEvent.setup();
        render(<LoginPage />);

        await user.click(screen.getByRole('tab', { name: 'Criar conta' }));
        await user.type(screen.getByLabelText('E-mail'), 'ana@gmail.com');
        await user.type(screen.getByLabelText('Senha'), 'secret1');
        await user.click(screen.getByRole('button', { name: 'Criar conta' }));

        expect(await screen.findByRole('alert')).toHaveTextContent('Se você entrou antes com Google ou Apple');
    });

    it('shows a clear message for wrong credentials', async () => {
        auth.loginWithEmail.mockRejectedValue(firebaseError('auth/invalid-credential'));
        const user = userEvent.setup();
        render(<LoginPage />);

        await user.type(screen.getByLabelText('E-mail'), 'ana@example.com');
        await user.type(screen.getByLabelText('Senha'), 'wrong-pass');
        await user.click(screen.getByRole('button', { name: 'Entrar com e-mail' }));

        expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha incorretos.');
    });

    it('sends a password reset link and confirms without revealing whether the account exists', async () => {
        const user = userEvent.setup();
        render(<LoginPage />);

        await user.click(screen.getByRole('button', { name: 'Esqueci minha senha' }));
        expect(screen.queryByLabelText('Senha')).not.toBeInTheDocument();
        await user.type(screen.getByLabelText('E-mail'), 'ana@example.com');
        await user.click(screen.getByRole('button', { name: 'Enviar link' }));

        expect(auth.resetPassword).toHaveBeenCalledWith('ana@example.com');
        expect(await screen.findByText(/Se existir uma conta com ana@example.com/)).toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Voltar para o login' }));
        expect(screen.getByLabelText('Senha')).toBeInTheDocument();
    });

    it('sends an unconfirmed account to the verification screen', () => {
        auth.currentUser = { uid: 'u1' };
        auth.needsEmailVerification = true;
        render(<LoginPage />);
        expect(navigate).toHaveBeenCalledWith('/verify-email', { replace: true });
    });
});
