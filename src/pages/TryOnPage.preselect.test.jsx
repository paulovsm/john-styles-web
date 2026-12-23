import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
    location: { state: null },
    wardrobe: { items: [], allItems: [] },
    outfits: [],
    toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock('react-router-dom', () => ({ useLocation: () => h.location }));
vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key, fallback) => (typeof fallback === 'string' ? fallback : key) }),
}));
vi.mock('../components/layout/MainLayout', () => ({ default: ({ children }) => <div>{children}</div> }));
vi.mock('../components/common/UsageCounter', () => ({ default: () => null }));
vi.mock('../contexts/WardrobeContext', () => ({ useWardrobeContext: () => h.wardrobe }));
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'u1' } }) }));
vi.mock('../contexts/UserProfileContext', () => ({
    useUserProfileContext: () => ({ profile: {}, updateProfile: vi.fn() }),
}));
vi.mock('../contexts/ToastContext', () => ({ useToast: () => h.toast }));
vi.mock('../experience/ExperienceContext', () => ({ useExperience: () => ({ isUniversal: false }) }));
vi.mock('../services/api/geminiService', () => ({ geminiService: { generateImage: vi.fn() } }));
vi.mock('../services/storage/firestoreService', () => ({
    firestoreService: { getOutfits: () => Promise.resolve(h.outfits) },
}));
// The page records invisible history events; keep Firebase out of this test.
vi.mock('../services/storage/lookHistoryService', () => ({ recordTryOnEvent: () => null }));
vi.mock('../utils/imageUtils', async () => {
    const actual = await vi.importActual('../utils/imageUtils');
    return { ...actual, getWardrobeThumbnailUrl: () => '' };
});

import TryOnPage from './TryOnPage';

const shirt = { id: 's1', name: 'Camisa', category: 'tops' };
const jeans = { id: 'j1', name: 'Jeans', category: 'bottoms' };
const sneakers = { id: 'k1', name: 'Tênis', category: 'shoes' };

// The wardrobe page left a "tops" filter on: the picker grid only shows the
// shirt, while the closet has all three pieces.
function withTopsFilter() {
    h.wardrobe = { items: [shirt], allItems: [shirt, jeans, sneakers] };
}

const selectedNames = () => {
    const heading = screen.getByText('Peças selecionadas:');
    return heading.closest('div').parentElement.textContent;
};

beforeEach(() => {
    vi.clearAllMocks();
    h.location = { state: null };
    h.outfits = [];
    withTopsFilter();
});

describe('TryOnPage selection with an active wardrobe filter', () => {
    it('keeps every pre-selected piece of the daily look, not just the visible ones', async () => {
        h.location = { state: { preselect: ['s1', 'j1', 'k1'] } };
        render(<TryOnPage />);

        await waitFor(() => expect(selectedNames()).toContain('Jeans'));
        expect(selectedNames()).toContain('Camisa');
        expect(selectedNames()).toContain('Tênis');
        // The grid itself still honours the filter.
        expect(screen.queryByRole('button', { name: /^Jeans/ })).not.toBeInTheDocument();
    });

    it('applies a saved outfit in full and does not report pieces as missing', async () => {
        const user = userEvent.setup();
        h.outfits = [{ id: 'o1', name: 'Look de sexta', itemIds: ['s1', 'j1', 'k1'] }];
        render(<TryOnPage />);

        await user.click(await screen.findByRole('button', { name: 'Look de sexta' }));

        expect(selectedNames()).toContain('Jeans');
        expect(selectedNames()).toContain('Tênis');
        expect(h.toast.info).not.toHaveBeenCalled();
    });

    it('lets the user remove a selected piece the filtered grid does not show', async () => {
        const user = userEvent.setup();
        h.location = { state: { preselect: ['s1', 'j1', 'k1'] } };
        render(<TryOnPage />);

        await waitFor(() => expect(selectedNames()).toContain('Jeans'));
        // Jeans is outside the "tops" filter, so the grid can't deselect it.
        expect(screen.queryByRole('button', { name: /^Jeans/ })).not.toBeInTheDocument();

        await user.click(screen.getByRole('button', { name: 'Remover Jeans' }));

        expect(selectedNames()).not.toContain('Jeans');
        expect(selectedNames()).toContain('Camisa');
        expect(selectedNames()).toContain('Tênis');
    });

    it('still drops a saved-outfit piece that left the wardrobe, and says so', async () => {
        const user = userEvent.setup();
        h.outfits = [{ id: 'o1', name: 'Look antigo', itemIds: ['s1', 'gone'] }];
        render(<TryOnPage />);

        await user.click(await screen.findByRole('button', { name: 'Look antigo' }));

        expect(selectedNames()).toContain('Camisa');
        expect(h.toast.info).toHaveBeenCalledTimes(1);
    });
});
