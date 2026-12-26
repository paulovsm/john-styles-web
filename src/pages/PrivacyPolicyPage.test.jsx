import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PrivacyPolicyPage from './PrivacyPolicyPage';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key, fallback) => (typeof fallback === 'string' ? fallback : key) }),
}));
vi.mock('react-router-dom', () => ({
    Link: ({ to, children, ...rest }) => <a href={to} {...rest}>{children}</a>,
}));
vi.mock('../experience/ExperienceContext', () => ({
    useExperience: () => ({ isUniversal: false }),
}));

const textOf = () => screen.getByRole('article').textContent.replace(/\s+/g, ' ');

describe('PrivacyPolicyPage', () => {
    it('discloses every context field the look history stores', () => {
        render(<PrivacyPolicyPage />);
        const text = textOf();
        // Mirrors buildContext/buildEvent/buildWardrobeSnapshot in the look history model.
        expect(text).toMatch(/Histórico de looks e peças/);
        expect(text).toMatch(/data, hora e fuso horário/);
        expect(text).toMatch(/hemisfério norte ou sul/);
        expect(text).toMatch(/retrato mensal das peças do guarda-roupa/);
        expect(text).toMatch(/se havia eventos no dia e a ocasião e o nível de formalidade estimados/);
        expect(text).toMatch(/Não guardamos títulos ou detalhes de eventos da agenda/);
    });

    it('lists in the Limited Use disclosure every calendar-derived field the history keeps', () => {
        render(<PrivacyPolicyPage />);
        const limitedUse = screen.getByRole('heading', { name: /Uso Limitado/ }).nextElementSibling.textContent.replace(/\s+/g, ' ');
        expect(limitedUse).toMatch(/apenas se havia eventos no dia e a ocasião e o nível de formalidade estimados/);
        expect(limitedUse).toMatch(/não são usados para publicidade/);
    });

    it('covers the store: what leaves the device, and what never does', () => {
        render(<PrivacyPolicyPage />);
        const store = screen.getByRole('heading', { name: 'Loja Fleek Authority' });
        expect(store).toHaveAttribute('id', 'loja');
        const text = textOf();
        expect(text).toMatch(/No seu aparelho guardamos só o número e o link da sacola/);
        expect(text).toMatch(/o CEP vai para a Nuvemshop .* Nós não guardamos o CEP/);
        expect(text).toMatch(/Esses números não são enviados nem guardados/);
    });

    it('states that the history is deleted with the account', () => {
        render(<PrivacyPolicyPage />);
        expect(textOf()).toMatch(/O histórico de looks e peças é mantido enquanto a conta existir e é excluído junto com ela/);
    });
});
