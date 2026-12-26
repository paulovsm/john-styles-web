import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import OnboardingPage from './OnboardingPage';
import { DEFAULT_STYLE_PREFERENCE } from '../utils/garmentTaxonomy';

const updateProfile = vi.fn();
const experienceState = vi.hoisted(() => ({ isUniversal: true, expandedOccasions: false }));
const authState = vi.hoisted(() => ({
    currentUser: { displayName: 'Ana Souza', email: 'ana@example.com' },
    updateDisplayName: null,
}));

vi.mock('react-i18next', () => ({
    // Second arg is a fallback string on some calls and an interpolation object
    // on others; only the string form may stand in for the translation.
    useTranslation: () => ({
        t: (key, fallback) => (typeof fallback === 'string' ? fallback : key),
        i18n: { language: 'pt' },
    }),
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn(), useLocation: () => ({ search: '' }) }));
vi.mock('../contexts/UserProfileContext', () => ({
    useUserProfileContext: () => ({ profile: {}, updateProfile }),
}));
vi.mock('../contexts/AuthContext', () => ({
    useAuth: () => authState,
}));
vi.mock('../services/api/geminiService', () => ({ geminiService: { analyzeProfile: vi.fn() } }));
vi.mock('../experience/ExperienceContext', () => ({
    useExperience: () => experienceState,
}));

/** Walks the wizard to the last step and submits. */
async function completeWizard(user) {
    // The review step is the last one; advance through everything before it.
    for (let i = 0; i < 6; i += 1) {
        await user.click(screen.getByRole('button', { name: 'Continuar' }));
    }
    await user.click(screen.getByRole('button', { name: 'onboarding.saveButton' }));
}

describe('OnboardingPage styling register', () => {
    beforeEach(() => {
        updateProfile.mockClear();
        localStorage.clear();
        experienceState.isUniversal = true;
        experienceState.expandedOccasions = false;
        authState.currentUser = { displayName: 'Ana Souza', email: 'ana@example.com' };
        authState.updateDisplayName = vi.fn().mockResolvedValue();
    });

    it('persists the picked styling register to the profile', async () => {
        const user = userEvent.setup();
        render(<OnboardingPage />);

        await user.click(screen.getByRole('button', { name: 'onboarding.stylePreference.womenswear' }));
        await completeWizard(user);

        expect(updateProfile).toHaveBeenCalledWith(
            expect.objectContaining({ stylePreference: 'womenswear' }),
        );
    });

    it('falls back to the neutral register when the step is skipped', async () => {
        const user = userEvent.setup();
        render(<OnboardingPage />);

        await completeWizard(user);

        expect(updateProfile).toHaveBeenCalledWith(
            expect.objectContaining({ stylePreference: DEFAULT_STYLE_PREFERENCE }),
        );
    });

    it('offers expanded occasions only in the preview', async () => {
        experienceState.expandedOccasions = true;
        const user = userEvent.setup();
        render(<OnboardingPage />);

        for (let i = 0; i < 3; i += 1) {
            await user.click(screen.getByRole('button', { name: 'Continuar' }));
        }

        expect(screen.getByRole('button', { name: 'onboarding.occasionOptions.travel' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'onboarding.occasionOptions.formalEvent' })).toBeInTheDocument();
    });

    it('keeps the production occasion catalog with the new presentation', async () => {
        const user = userEvent.setup();
        render(<OnboardingPage />);
        for (let i = 0; i < 3; i += 1) {
            await user.click(screen.getByRole('button', { name: 'Continuar' }));
        }
        expect(screen.getByRole('button', { name: 'onboarding.occasionOptions.work' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'onboarding.occasionOptions.travel' })).not.toBeInTheDocument();
    });
});

describe('OnboardingPage name step', () => {
    beforeEach(() => {
        updateProfile.mockClear();
        localStorage.clear();
        experienceState.isUniversal = true;
        experienceState.expandedOccasions = false;
        authState.updateDisplayName = vi.fn().mockResolvedValue();
    });

    it('skips the name step when the account already has a name', () => {
        authState.currentUser = { displayName: 'Ana Souza', email: 'ana@example.com' };
        render(<OnboardingPage />);
        expect(screen.queryByLabelText('Seu nome')).not.toBeInTheDocument();
    });

    it('asks an email sign-up for a name and saves it to the profile before moving on', async () => {
        authState.currentUser = { displayName: null, email: 'ana@example.com' };
        const user = userEvent.setup();
        render(<OnboardingPage />);

        // No skipping a required name.
        expect(screen.queryByRole('button', { name: 'Pular' })).not.toBeInTheDocument();
        await user.click(screen.getByRole('button', { name: 'Continuar' }));
        expect(screen.getByRole('alert')).toHaveTextContent('Digite seu nome para continuar.');
        expect(authState.updateDisplayName).not.toHaveBeenCalled();

        await user.type(screen.getByLabelText('Seu nome'), '  Ana Souza  ');
        await user.click(screen.getByRole('button', { name: 'Continuar' }));

        expect(authState.updateDisplayName).toHaveBeenCalledWith('Ana Souza');
        expect(screen.queryByLabelText('Seu nome')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'onboarding.stylePreference.womenswear' })).toBeInTheDocument();
    });

    it('stays on the name step and explains when saving fails', async () => {
        authState.currentUser = { displayName: '', email: 'ana@example.com' };
        authState.updateDisplayName = vi.fn().mockRejectedValue(new Error('offline'));
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const user = userEvent.setup();
        render(<OnboardingPage />);

        await user.type(screen.getByLabelText('Seu nome'), 'Ana');
        await user.click(screen.getByRole('button', { name: 'Continuar' }));

        expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível salvar seu nome. Tente novamente.');
        expect(screen.getByLabelText('Seu nome')).toBeInTheDocument();
    });
});
