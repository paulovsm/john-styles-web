import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import StoreRouteError from './StoreRouteError';

const CHROME = 'Failed to fetch dynamically imported module: https://fleekauthority.com/assets/StoreHomePage-x.js';

function open(message, reload = vi.fn()) {
    const Broken = () => { throw new TypeError(message); };
    const router = createMemoryRouter([{ path: '/', element: <Broken />, errorElement: <StoreRouteError reload={reload} /> }]);
    const view = render(<RouterProvider router={router} />);
    return { reload, view };
}
const title = () => screen.queryByRole('heading', { name: 'Não conseguimos abrir esta página' });

beforeEach(() => {
    sessionStorage.clear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => vi.restoreAllMocks());

describe('when a page of the store cannot open', () => {
    it.each([
        ['Chrome', CHROME],
        ['Firefox', 'error loading dynamically imported module: https://fleekauthority.com/assets/a.js'],
        ['Safari', 'Importing a module script failed.'],
        ['Safari, file gone', "'text/html' is not a valid JavaScript MIME type."],
        ['Vite, style sheet', 'Unable to preload CSS for /assets/StoreLayout-x.css'],
    ])('reloads by itself once for a missing file (%s)', (_, message) => {
        const { reload } = open(message);
        expect(reload).toHaveBeenCalled();
        expect(title()).not.toBeInTheDocument();
    });

    it('does not reload in a loop: the second failure in a row explains and offers the button', () => {
        open(CHROME).view.unmount();
        const { reload } = open(CHROME);
        expect(reload).not.toHaveBeenCalled();
        expect(title()).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Recarregar' }));
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('does not reload without a connection, nor for an error a reload cannot fix', () => {
        const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
        const offline = open(CHROME);
        expect(offline.reload).not.toHaveBeenCalled();
        expect(title()).toBeInTheDocument();
        offline.view.unmount();
        online.mockReturnValue(true);
        expect(open('x is not a function').reload).not.toHaveBeenCalled();
        expect(title()).toBeInTheDocument();
    });

    it.each(['getItem', 'setItem'])('explains instead of reloading when the browser keeps no memory of it (%s)', (method) => {
        vi.spyOn(Storage.prototype, method).mockImplementation(() => { throw new Error('blocked'); });
        expect(open(CHROME).reload).not.toHaveBeenCalled();
        expect(title()).toBeInTheDocument();
    });
});
