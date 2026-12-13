import React from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import VerifyEmailPage from './VerifyEmailPage';

const navigate = vi.fn();
const auth = vi.hoisted(() => ({}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key, opt) => {
            if (typeof opt === 'string') return opt;
            if (opt?.defaultValue) return opt.defaultValue.replace(/\{\{(\w+)\}\}/g, (_, k) => opt[k]);
            return key;
        },
    }),
}));
vi.mock('react-router-dom', () => ({
    useNavigate: () => navigate,
    Navigate: ({ to }) => <div data-testid="redirect">{to}</div>,
}));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../experience/ExperienceContext', () => ({
    useExperience: () => ({ isUniversal: true, isPreview: false }),
}));
vi.mock('../hooks/useDocumentMeta', () => ({ default: () => {} }));

describe('VerifyEmailPage', () => {
    beforeEach(() => {
        navigate.mockClear();
        Object.assign(auth, {
            currentUser: { email: 'ana@example.com' },
            needsEmailVerification: true,
            verificationSendError: null,
            sendVerificationEmail: vi.fn().mockResolvedValue(),
            refreshEmailVerification: vi.fn().mockResolvedValue(false),
            logout: vi.fn().mockResolvedValue(),
        });
    });

    it('tells the user where the link went', () => {
        render(<VerifyEmailPage />);
        expect(screen.getByText(/Enviamos um link de confirmação para ana@example.com/)).toBeInTheDocument();
    });

    it('says so when the first email could not be sent', () => {
        auth.verificationSendError = new Error('quota');
        render(<VerifyEmailPage />);
        expect(screen.getByRole('alert')).toHaveTextContent('Não conseguimos enviar o e-mail de confirmação.');
    });

    it('resends the email, then holds the button for a cooldown', async () => {
        const user = userEvent.setup();
        render(<VerifyEmailPage />);

        await user.click(screen.getByRole('button', { name: 'Reenviar e-mail' }));

        expect(auth.sendVerificationEmail).toHaveBeenCalledTimes(1);
        expect(screen.getByRole('status')).toHaveTextContent('E-mail reenviado.');
        expect(screen.getByRole('button', { name: /Reenviar em \d+s/ })).toBeDisabled();
    });

    it('moves on once the address is confirmed', async () => {
        auth.refreshEmailVerification.mockResolvedValue(true);
        const user = userEvent.setup();
        render(<VerifyEmailPage />);

        await user.click(screen.getByRole('button', { name: 'Já confirmei' }));

        expect(navigate).toHaveBeenCalledWith('/dashboard', { replace: true });
    });

    it('explains when the confirmation has not happened yet', async () => {
        const user = userEvent.setup();
        render(<VerifyEmailPage />);

        await user.click(screen.getByRole('button', { name: 'Já confirmei' }));

        expect(screen.getByRole('status')).toHaveTextContent('Ainda não identificamos a confirmação.');
        expect(navigate).not.toHaveBeenCalled();
    });

    it('checks again when the tab regains focus', async () => {
        render(<VerifyEmailPage />);
        await act(async () => { window.dispatchEvent(new Event('focus')); });
        expect(auth.refreshEmailVerification).toHaveBeenCalled();
    });

    it('redirects away when there is nothing to verify', () => {
        auth.needsEmailVerification = false;
        render(<VerifyEmailPage />);
        expect(screen.getByTestId('redirect')).toHaveTextContent('/dashboard');
    });

    it('sends signed-out visitors to the login page', () => {
        auth.currentUser = null;
        render(<VerifyEmailPage />);
        expect(screen.getByTestId('redirect')).toHaveTextContent('/login');
    });
});
