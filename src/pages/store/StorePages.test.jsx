import React from 'react';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import StoreLayout from './StoreLayout';
import StoreHomePage from './StoreHomePage';
import StoreProductPage from './StoreProductPage';
import { normalizeProduct } from '../../storefront/catalog';
import { STORE_ROBOTS } from '../../storefront/seo';
import { clearCatalogCache } from '../../storefront/storeApi';
import { rawEgyptian, rawModal, rawPolo } from '../../storefront/__fixtures__/storefront';

const products = [rawEgyptian, rawModal, rawPolo].map(normalizeProduct);
const json = (body, status = 200) => Promise.resolve({ ok: status < 400, status, json: async () => body });

const apiCart = (lines) => ({
    cart: {
        id: 'cart_test',
        currency: 'BRL',
        total_quantity: lines.reduce((sum, line) => sum + line.quantity, 0),
        cost: { subtotal: '139.90', discount: '0.00', total: '139.90' },
        line_items: lines,
    },
});

/** Fake backend: our catalog endpoint + the Storefront cart endpoints. */
function installFetch({ catalogDown = false } = {}) {
    const calls = [];
    const fetchMock = vi.fn((url, init = {}) => {
        calls.push({ url, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : undefined });
        if (url.startsWith('/api/store')) {
            if (catalogDown) return json({ error: { code: 'STORE_UNAVAILABLE' } }, 503);
            const params = new URLSearchParams(url.split('?')[1]);
            if (params.get('op') === 'products') return json({ data: products, stale: false });
            const product = products.find((entry) => entry.handle === params.get('handle'));
            return product ? json({ data: product }) : json({ error: { code: 'NOT_FOUND' } }, 404);
        }
        if (url.endsWith('/carts') && init.method === 'POST') return json(apiCart([]), 201);
        if (url.endsWith('/line-items') && init.method === 'POST') {
            const body = JSON.parse(init.body);
            return json(apiCart([{
                id: 'line_1', product_id: body.product_id, variant_id: body.variant_id, name: 'Camiseta Tech Modal Masculina | X',
                variant_options: [{ value: 'Azul Marinho' }, { value: 'M' }], quantity: body.quantity,
                cost: { unit_price: '139.90', total: '139.90' }, availability: { status: 'available', available_quantity: 1 },
                instructions: { can_remove: true, can_update_quantity: true },
            }]));
        }
        return json({}, 404);
    });
    vi.stubGlobal('fetch', fetchMock);
    return calls;
}

function renderStore(path) {
    const router = createMemoryRouter([
        {
            path: '/loja',
            element: <StoreLayout />,
            children: [
                { index: true, element: <StoreHomePage /> },
                { path: ':handle', element: <StoreProductPage /> },
            ],
        },
    ], { initialEntries: [path] });
    return render(<RouterProvider router={router} />);
}

beforeEach(() => {
    localStorage.clear();
    clearCatalogCache();
    window.scrollTo = vi.fn();
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('/loja', () => {
    it('shows the three pieces with real prices, a single h1 and the robots policy of the launch flag', async () => {
        installFetch();
        renderStore('/loja');
        expect(await screen.findByRole('heading', { level: 3, name: 'Camiseta Algodão Egípcio' })).toBeInTheDocument();
        expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
        expect(screen.getByRole('heading', { level: 3, name: 'Camiseta Tech Modal' })).toBeInTheDocument();
        expect(screen.getByRole('heading', { level: 3, name: 'Polo Piquet Pima Lisa' })).toBeInTheDocument();
        expect(screen.getAllByText('R$ 139,90').length).toBeGreaterThanOrEqual(2);
        expect(screen.getByText('R$ 249,99')).toBeInTheDocument();
        // Colors without stock (white, royal, green) are not advertised.
        expect(screen.queryByText('Branco')).not.toBeInTheDocument();
        expect(document.head.querySelector('meta[name="robots"]').getAttribute('content')).toBe(STORE_ROBOTS);
    });

    it('shows an honest error with no prices when the catalog is down, and retries', async () => {
        installFetch({ catalogDown: true });
        renderStore('/loja');
        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent('Não conseguimos carregar as peças agora.');
        expect(screen.queryByText(/R\$/)).not.toBeInTheDocument();

        installFetch();
        await userEvent.click(within(alert).getByRole('button', { name: 'Tentar de novo' }));
        expect(await screen.findByRole('heading', { level: 3, name: 'Camiseta Tech Modal' })).toBeInTheDocument();
    });

    it('keeps 5 pieces as the default week and offers 1 piece first, unselected', async () => {
        installFetch();
        renderStore('/loja');
        // The fieldset and its button row both carry the name: take the inner row.
        const group = (await screen.findAllByRole('group', { name: 'Peças' })).at(-1);
        const choices = within(group).getAllByRole('button');
        expect(choices.map((button) => button.textContent)).toEqual(['1 · só uma peça', '3 · lavando no meio', '5 · uma por dia']);
        expect(choices[0]).toHaveAttribute('aria-pressed', 'false');
        expect(choices[2]).toHaveAttribute('aria-pressed', 'true');
        expect(screen.queryAllByRole('group', { name: 'Qual peça' })).toHaveLength(0);
    });

    it('buys a single chosen piece from real stock in the chosen size', async () => {
        const calls = installFetch();
        renderStore('/loja');
        await userEvent.click(await screen.findByRole('button', { name: '1 · só uma peça' }));
        const sizes = screen.getAllByRole('group', { name: 'Seu tamanho' }).at(-1);
        const pieces = screen.getAllByRole('group', { name: 'Qual peça' }).at(-1);

        // M: the polo has black and navy in stock; the slot offers only its colors.
        await userEvent.click(within(sizes).getByRole('button', { name: 'M' }));
        await userEvent.click(within(pieces).getByRole('button', { name: 'Polo Pima' }));
        const color = screen.getByRole('combobox', { name: 'Cor' });
        expect(within(color).getAllByRole('option').map((option) => option.textContent)).toEqual(['Azul Marinho', 'Preto']);
        expect(screen.getByText('R$ 249,99', { selector: 'strong' })).toBeInTheDocument();

        // P: only the egyptian has stock, so the others are disabled and the pick moves to it.
        await userEvent.click(within(sizes).getByRole('button', { name: 'P' }));
        expect(within(pieces).getByRole('button', { name: /^Polo Pima\s*\(sem estoque em P\)$/ })).toBeDisabled();
        expect(within(pieces).getByRole('button', { name: /^Tech Modal\s*\(sem estoque em P\)$/ })).toBeDisabled();
        expect(within(pieces).getByRole('button', { name: 'Algodão Egípcio' })).toHaveAttribute('aria-pressed', 'true');

        await userEvent.click(screen.getByRole('button', { name: 'Adicionar a peça à sacola' }));
        await screen.findByRole('dialog', { name: 'Sacola' });
        const egyptianBlackP = products[0].variants.find((variant) => variant.color === 'Preto' && variant.size === 'P');
        const adds = calls.filter((call) => call.url.endsWith('/line-items'));
        expect(adds).toHaveLength(1);
        expect(adds[0].body).toEqual({ product_id: 212447909, variant_id: egyptianBlackP.id, quantity: 1 });
    });

    it('leaves fabric composition out of the home page', async () => {
        installFetch();
        renderStore('/loja');
        await screen.findByRole('heading', { level: 3, name: 'Camiseta Tech Modal' });
        // No fiber percentages anywhere on the home ("com elastano" in a use line is fine).
        expect(document.body.textContent).not.toMatch(/\d+\s*%\s*(algodão|modal|elastano|pima)/i);
        expect(screen.queryByText(/Composição/)).not.toBeInTheDocument();
    });

    it('opens an empty bag with a way back to the pieces', async () => {
        installFetch();
        renderStore('/loja');
        await userEvent.click(await screen.findByRole('button', { name: /Abrir sacola, vazia/ }));
        const dialog = screen.getByRole('dialog', { name: 'Sacola' });
        expect(within(dialog).getByText('Sua sacola está vazia.')).toBeInTheDocument();
        expect(within(dialog).queryByRole('button', { name: 'Finalizar compra' })).not.toBeInTheDocument();
    });
});

describe('/loja/:handle', () => {
    it('disables sold-out sizes and says so to screen readers', async () => {
        installFetch();
        renderStore('/loja/camiseta-tech-modal-trabalho');
        expect(await screen.findByRole('heading', { level: 1, name: 'Camiseta Tech Modal' })).toBeInTheDocument();
        const sizes = screen.getByRole('group', { name: /Tamanho/ });
        // Navy: only M in stock.
        expect(within(sizes).getByRole('button', { name: 'M' })).toBeEnabled();
        expect(within(sizes).getByRole('button', { name: /^P\s*\(esgotado\)$/ })).toBeDisabled();
        expect(screen.getByText('Últimas unidades neste tamanho.')).toBeInTheDocument();
    });

    it('switching color keeps the size only when it exists in the new color', async () => {
        installFetch();
        renderStore('/loja/camiseta-tech-modal-trabalho');
        await screen.findByRole('heading', { level: 1 });
        await userEvent.click(screen.getByRole('button', { name: 'Preto' }));
        // Black has only G: M is cleared, so nothing is bought by accident.
        expect(screen.getByRole('button', { name: 'G' })).toBeEnabled();
        expect(screen.getByRole('button', { name: /^M\s*\(esgotado\)$/ })).toBeDisabled();
        await userEvent.click(screen.getByRole('button', { name: 'Adicionar à sacola' }));
        expect(screen.getByRole('alert')).toHaveTextContent('Escolha um tamanho disponível.');
    });

    it('adds the selected variant to a real cart and opens the bag', async () => {
        const calls = installFetch();
        renderStore('/loja/camiseta-tech-modal-trabalho');
        await screen.findByRole('heading', { level: 1 });
        await userEvent.click(screen.getByRole('button', { name: 'Adicionar à sacola' }));
        const dialog = await screen.findByRole('dialog', { name: 'Sacola' });
        expect(within(dialog).getByText('Camiseta Tech Modal', { selector: 'p' })).toBeInTheDocument();
        const add = calls.find((call) => call.url.endsWith('/line-items'));
        expect(add.body).toEqual({ product_id: 234304597, variant_id: 1029647678, quantity: 1 });
        expect(within(dialog).getByRole('button', { name: 'Finalizar compra' })).toBeEnabled();
        // available_quantity 1 → "+" is disabled.
        expect(within(dialog).getByRole('button', { name: 'Aumentar quantidade' })).toBeDisabled();
    });

    it('suggests a size and selects it', async () => {
        installFetch();
        renderStore('/loja/camiseta-algodao-egipcio-masculina-elegancia-classica-com-estrutura-refinada');
        await screen.findByRole('heading', { level: 1 });
        await userEvent.click(screen.getByRole('button', { name: 'Qual meu tamanho?' }));
        await userEvent.type(screen.getByLabelText('Altura (cm)'), '176');
        await userEvent.type(screen.getByLabelText('Peso (kg)'), '72');
        await userEvent.click(screen.getByRole('button', { name: 'Sugerir tamanho' }));
        // Black M is sold out; navy M has stock → the advisor offers the switch.
        expect(screen.getByText(/Sugestão: M\./)).toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: 'Escolher azul marinho M' }));
        expect(screen.getByRole('button', { name: 'Azul Marinho' })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByRole('button', { name: 'M' })).toHaveAttribute('aria-pressed', 'true');
    });

    it.each([
        [0, '100% algodão egípcio de fibra longa'],
        [1, '91% modal, 9% elastano'],
        [2, '97% algodão Pima, 3% elastano'],
    ])('shows the catalog composition in the same label/value layout (product %i)', async (index, composition) => {
        installFetch();
        renderStore(`/loja/${products[index].handle}`);
        await screen.findByRole('heading', { level: 1 });
        const row = screen.getByText('Composição', { selector: 'dt' }).closest('div');
        expect(within(row).getByText(composition, { selector: 'dd' })).toBeInTheDocument();
    });

    it('shows a not-found page for an unknown handle', async () => {
        installFetch();
        renderStore('/loja/nao-existe');
        expect(await screen.findByRole('heading', { level: 1, name: 'Peça não encontrada' })).toBeInTheDocument();
    });
});
