import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import WardrobeTutorial from './WardrobeTutorial';
import en from '../../i18n/locales/en.json';
import es from '../../i18n/locales/es.json';
import pt from '../../i18n/locales/pt.json';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key) => key }),
}));

describe('WardrobeTutorial', () => {
    it('explains the individual flow and exposes both actions', () => {
        const onAddItem = vi.fn();
        const onDismiss = vi.fn();
        render(<WardrobeTutorial onAddItem={onAddItem} onDismiss={onDismiss} />);

        expect(screen.getByText('wardrobe.tutorial.steps.photo.title', { exact: false })).toBeInTheDocument();
        expect(screen.getByText('wardrobe.tutorial.steps.analyze.title', { exact: false })).toBeInTheDocument();
        expect(screen.getByText('wardrobe.tutorial.steps.review.title', { exact: false })).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'wardrobe.tutorial.cta' }));
        fireEvent.click(screen.getByRole('button', { name: 'wardrobe.tutorial.dismiss' }));
        expect(onAddItem).toHaveBeenCalledTimes(1);
        expect(onDismiss).toHaveBeenCalledTimes(1);
    });

    it.each(Object.entries({ pt, en, es }))('points to the form button by the name it has on screen (%s)', (_, { wardrobe }) => {
        expect(wardrobe.tutorial.steps.analyze.description).toContain(wardrobe.addModal.analyzeAI);
    });
});
