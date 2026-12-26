import React from 'react';
import { RouterProvider, createMemoryRouter } from 'react-router-dom';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import StoreLayout from './StoreLayout';
import StoreHomePage from './StoreHomePage';
import StoreProductPage from './StoreProductPage';
import { CART_STORAGE_KEY } from '../../storefront/StoreCartContext';
import { STORE_ROBOTS } from '../../storefront/seo';
import { clearCatalogCache } from '../../storefront/storeApi';
import { createFakeStorefront } from '../../storefront/__fixtures__/fakeStorefront';

const auth = vi.hoisted(() => ({ currentUser: null }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => auth }));

const EGYPTIAN = '/loja/camiseta-algodao-egipcio-masculina-elegancia-classica-com-estrutura-refinada';
const MODAL = '/loja/camiseta-tech-modal-trabalho';
const POLO = '/loja/polo-piquet-pima-lisa-profissional';

const EGYPTIAN_BLACK_P = 923535345;
const EGYPTIAN_NAVY_M = 923535399; // 3 in stock
const MODAL_NAVY_M = 1029647678; // 1 in stock
const MODAL_BLACK_G = 1029647695;
const MODAL_BLACK_M_SOLD_OUT = 1029647694;
const POLO_BLACK_M = 1029617775;
const POLO_NAVY_M = 1029617694;

let shop;

function renderStore(...entries) {
    const router = createMemoryRouter([
        {
            path: '/loja',
            element: <StoreLayout />,
            children: [
                { index: true, element: <StoreHomePage /> },
                { path: ':handle', element: <StoreProductPage /> },
            ],
        },
    ], { initialEntries: entries });
    render(<RouterProvider router={router} />);
    return router;
}

const button = (name) => screen.getByRole('button', { name });
const bag = () => screen.findByRole('dialog', { name: 'Sacola' });
const click = (element) => userEvent.click(element);

beforeEach(() => {
    localStorage.clear();
    clearCatalogCache();
    auth.currentUser = null;
    window.scrollTo = vi.fn();
    Element.prototype.scrollIntoView = vi.fn();
    shop = createFakeStorefront();
    vi.stubGlobal('fetch', vi.fn(shop.fetch));
});

afterEach(() => {
    vi.unstubAllGlobals();
    delete Element.prototype.scrollIntoView;
});

describe('store footer', () => {
    it.each(['/loja', MODAL, '/loja/nao-existe'])('says who sells and how to reach them on %s', async (path) => {
        renderStore(path);
        const footer = within(await screen.findByRole('contentinfo'));
        expect(footer.getByText('GLPV COMERCIO DE VESTUARIO LTDA')).toBeInTheDocument();
        expect(footer.getByText('CNPJ 58.580.091/0001-61')).toBeInTheDocument();
        expect(footer.getByText('Av. Paulista, 726, conj. 1202, Bela Vista, São Paulo/SP, CEP 01310-910')).toBeInTheDocument();
        expect(footer.getByRole('link', { name: 'contato@fleekauthority.com' })).toHaveAttribute('href', 'mailto:contato@fleekauthority.com');
    });
});

describe('/loja', () => {
    it('shows the three pieces with real prices, a single h1 and the robots policy of the launch flag', async () => {
        renderStore('/loja');
        expect(await screen.findByRole('heading', { level: 3, name: 'Camiseta Algodão Egípcio' })).toBeInTheDocument();
        expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
        expect(screen.getByRole('heading', { level: 3, name: 'Camiseta Tech Modal' })).toBeInTheDocument();
        expect(screen.getByRole('heading', { level: 3, name: 'Polo Piquet Pima Lisa' })).toBeInTheDocument();
        expect(screen.getAllByText('R$ 169,90').length).toBeGreaterThanOrEqual(2);
        expect(screen.getByText('R$ 249,99', { selector: '.st-card__price' })).toBeInTheDocument();
        expect(document.head.querySelector('meta[name="robots"]').getAttribute('content')).toBe(STORE_ROBOTS);
    });

    it('tells on each card which sizes are in stock in each color, and only those', async () => {
        renderStore('/loja');
        const card = (await screen.findByRole('heading', { level: 3, name: 'Camiseta Tech Modal' })).closest('article');
        const stock = within(card).getByRole('list', { name: 'Cores e tamanhos em estoque' });
        expect(within(stock).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Azul Marinho: M', 'Preto: G']);
        // The photo says which color it shows, and the link is named after the piece alone.
        expect(within(card).getByRole('img', { name: 'Camiseta Tech Modal em azul marinho, frente' })).toBeInTheDocument();
        expect(within(card).getByRole('link', { name: 'Camiseta Tech Modal' })).toHaveAttribute('href', MODAL);
    });

    it('shows an honest error with no prices when the catalog is down, and retries', async () => {
        shop.setCatalogDown(true);
        renderStore('/loja');
        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent('Não conseguimos carregar as peças agora.');
        expect(screen.queryByText(/R\$/)).not.toBeInTheDocument();

        shop.setCatalogDown(false);
        await click(within(alert).getByRole('button', { name: 'Tentar de novo' }));
        expect(await screen.findByRole('heading', { level: 3, name: 'Camiseta Tech Modal' })).toBeInTheDocument();
    });

    it('leaves fabric composition out of the home page', async () => {
        renderStore('/loja');
        await screen.findByRole('heading', { level: 3, name: 'Camiseta Tech Modal' });
        expect(document.body.textContent).not.toMatch(/\d+\s*%\s*(algodão|modal|elastano|pima)/i);
        expect(screen.queryByText(/Composição/)).not.toBeInTheDocument();
    });

    it('survives a malformed anchor in the address', async () => {
        renderStore('/loja#%');
        expect(await screen.findByRole('heading', { level: 3, name: 'Camiseta Tech Modal' })).toBeInTheDocument();
    });
});

describe('progressive discount', () => {
    /** Text with plain spaces: Intl puts a no-break one after "R$". */
    const textOf = (element) => element.textContent.replace(/\s+/g, ' ');
    const rowsOf = (root) => [...root.querySelectorAll('.st-cart-summary > div:not(.st-cart-summary__note)')].map(textOf);
    const tiersOf = (root) => within(within(root).getByRole('list', { name: 'Preço por peça com desconto' }))
        .getAllByRole('listitem').map(textOf);
    const TSHIRT_TIERS = ['3+ peças (16% OFF) R$ 142,72/peça', '5+ peças (20% OFF) R$ 135,92/peça'];
    const POLO_TIERS = ['3+ peças (16% OFF) R$ 209,99/peça', '5+ peças (20% OFF) R$ 199,99/peça'];

    it('opens the store with the two tiers, and shows them priced on every card', async () => {
        renderStore('/loja');
        const banner = screen.getByRole('region', { name: 'Leve mais peças e pague menos em cada uma' });
        expect(within(banner).getAllByRole('listitem').map(textOf)).toEqual(['16% OFF em 3+ peças', '20% OFF em 5+ peças']);
        expect(banner).toHaveTextContent('Combine peças de toda a loja');
        const cardOf = async (name) => (await screen.findByRole('heading', { level: 3, name })).closest('article');
        expect(tiersOf(await cardOf('Camiseta Algodão Egípcio'))).toEqual(TSHIRT_TIERS);
        expect(tiersOf(await cardOf('Camiseta Tech Modal'))).toEqual(TSHIRT_TIERS);
        expect(tiersOf(await cardOf('Polo Piquet Pima Lisa'))).toEqual(POLO_TIERS);
    });

    it.each([[MODAL, 'R$ 169,90', TSHIRT_TIERS], [POLO, 'R$ 249,99', POLO_TIERS]])('shows base price and tiers on the page of the piece (%s)', async (path, base, tiers) => {
        renderStore(path);
        await screen.findByRole('heading', { level: 1 });
        const block = screen.getByRole('region', { name: 'Leve mais peças e pague menos em cada uma' });
        expect(tiersOf(block)).toEqual(tiers);
        expect(block).toHaveTextContent('O desconto entra na sacola e no checkout da Nuvemshop');
        expect(textOf(document.querySelector('.st-product__price'))).toBe(base);
    });

    it('follows the number of pieces in the week, and never calls it a plain sum', async () => {
        renderStore('/loja');
        const section = (await screen.findByRole('heading', { name: 'Monte sua semana' })).closest('section');
        expect(section).toHaveTextContent('5 peças: 20% OFF em todas.');
        expect(rowsOf(section)).toEqual(['SubtotalR$ 1.009,68', 'Desconto (20% OFF)− R$ 201,94', 'Total com descontoR$ 807,74']);
        expect([...section.querySelectorAll('.st-week__price')].map(textOf)).toEqual([
            'R$ 169,90 R$ 135,92', 'R$ 169,90 R$ 135,92', 'R$ 249,99 R$ 199,99', 'R$ 169,90 R$ 135,92', 'R$ 249,99 R$ 199,99',
        ]);

        await click(button('3 · lavando no meio'));
        expect(section).toHaveTextContent('3 peças: 16% OFF em todas. Faltam 2 peças para 20% OFF.');
        await click(button('1 · só uma peça'));
        expect(section).toHaveTextContent('1 peça: ainda sem desconto. Faltam 2 peças para 16% OFF.');
        expect(rowsOf(section)).toEqual(['SubtotalR$ 169,90', 'TotalR$ 169,90']);
        expect(section).not.toHaveTextContent(/soma das peças/i);
    });

    it('counts every piece of the bag together, and follows it down', async () => {
        renderStore(`/loja?sacola=${EGYPTIAN_NAVY_M}-2,${POLO_BLACK_M}-1`);
        const dialog = await bag();
        await within(dialog).findByText('3 peças: 16% OFF em todas.');
        expect(dialog).toHaveTextContent('Faltam 2 peças para 20% OFF.');
        expect(rowsOf(dialog)).toEqual(['SubtotalR$ 589,79', 'Desconto (16% OFF)− R$ 94,37', 'Total com descontoR$ 495,42']);
        expect(dialog).toHaveTextContent(/R\$\s142,72 por peça com 16% OFF/);
        expect(dialog).toHaveTextContent(/R\$\s209,99 por peça com 16% OFF/);

        await click(button('Remover Polo Piquet Pima Lisa, Preto, M'));
        await within(dialog).findByText('2 peças: ainda sem desconto.');
        expect(dialog).toHaveTextContent('Falta 1 peça para 16% OFF.');
        expect(rowsOf(dialog)).toEqual(['SubtotalR$ 339,80', 'TotalR$ 339,80']);
        expect(dialog).not.toHaveTextContent('por peça com');
    });

    it('gives 20% in the bag from 5 pieces on', async () => {
        renderStore('/loja');
        await click(await screen.findByRole('button', { name: 'Adicionar as 5 peças à sacola' }));
        const dialog = await bag();
        await within(dialog).findByText('5 peças: 20% OFF em todas.');
        expect(rowsOf(dialog)).toEqual(['SubtotalR$ 1.009,68', 'Desconto (20% OFF)− R$ 201,94', 'Total com descontoR$ 807,74']);
    });
});

describe('Monte sua semana', () => {
    const daysOf = () => screen.getAllByRole('combobox').map((select) => select.selectedOptions[0].textContent);

    it('keeps 5 pieces as the default week and offers 1 piece first, unselected', async () => {
        renderStore('/loja');
        const group = await screen.findByRole('group', { name: 'Quantas peças?' });
        const choices = within(group).getAllByRole('button');
        expect(choices.map((choice) => choice.textContent)).toEqual(['1 · só uma peça', '3 · lavando no meio', '5 · uma por dia']);
        expect(choices[0]).toHaveAttribute('aria-pressed', 'false');
        expect(choices[2]).toHaveAttribute('aria-pressed', 'true');
        expect(screen.queryByRole('group', { name: 'Qual peça?' })).not.toBeInTheDocument();
    });

    it('varies piece and color with the stock of the size, and says when colors cannot alternate', async () => {
        renderStore('/loja');
        await screen.findByRole('group', { name: 'Quantas peças?' });
        // M has one black piece only: it splits the navy ones, and no day repeats the day before.
        expect(daysOf()).toEqual([
            'Tech Modal · Azul Marinho', 'Algodão Egípcio · Azul Marinho', 'Polo Pima · Preto',
            'Algodão Egípcio · Azul Marinho', 'Polo Pima · Azul Marinho',
        ]);
        expect(screen.getByText('No tamanho M, o estoque de hoje não dá para alternar as cores todos os dias.')).toBeInTheDocument();
        expect(screen.getByText('5 peças no tamanho M')).toBeInTheDocument();

        await click(within(screen.getByRole('group', { name: 'Seu tamanho' })).getByRole('button', { name: 'G' }));
        expect(daysOf()).toEqual([
            'Tech Modal · Preto', 'Algodão Egípcio · Azul Marinho', 'Polo Pima · Preto',
            'Algodão Egípcio · Azul Marinho', 'Tech Modal · Preto',
        ]);
        expect(screen.queryByText(/alternar as cores/)).not.toBeInTheDocument();
    });

    it('explains a short week before the days, without empty boxes', async () => {
        renderStore('/loja');
        await click(within(await screen.findByRole('group', { name: 'Seu tamanho' })).getByRole('button', { name: 'P' }));
        expect(screen.getByText('Em P, o estoque de agora monta 2 de 5 dias.')).toBeInTheDocument();
        expect(daysOf()).toEqual(['Algodão Egípcio · Preto', 'Algodão Egípcio · Azul Marinho']);
    });

    it('opens in the size chosen on the product page the shopper came from', async () => {
        const router = renderStore(`${MODAL}?variante=${MODAL_BLACK_G}`);
        await click(await screen.findByRole('link', { name: 'Montar a semana inteira no seu tamanho' }));
        expect(await screen.findByText('5 peças no tamanho G')).toBeInTheDocument();
        expect(router.state.location.hash).toBe('#semana');
        expect(screen.getByRole('heading', { name: 'Monte sua semana' })).toHaveFocus();
    });

    it('buys a single chosen piece, and keeps the choice when the new size does not have it', async () => {
        renderStore('/loja');
        await click(await screen.findByRole('button', { name: '1 · só uma peça' }));
        const sizes = screen.getByRole('group', { name: 'Seu tamanho' });
        const pieces = screen.getByRole('group', { name: 'Qual peça?' });

        await click(within(pieces).getByRole('button', { name: 'Polo Pima' }));
        const color = screen.getByRole('combobox', { name: 'Cor' });
        expect(within(color).getAllByRole('option').map((option) => option.textContent)).toEqual(['Azul Marinho', 'Preto']);
        expect(screen.getByText('Polo Piquet Pima Lisa · Preto · M')).toBeInTheDocument();
        expect(screen.getByText('R$ 249,99', { selector: 'strong' })).toBeInTheDocument();

        // P: only the egyptian has stock. Nothing is swapped on the shopper's behalf.
        await click(within(sizes).getByRole('button', { name: 'P' }));
        expect(screen.getByText('Polo Pima não tem P em estoque agora. Escolha outra peça ou outro tamanho.')).toBeInTheDocument();
        expect(within(pieces).getByRole('button', { name: 'Polo Pima sem P' })).toHaveAttribute('aria-pressed', 'true');
        expect(within(pieces).getByRole('button', { name: 'Tech Modal sem P' })).toBeDisabled();
        expect(button('Adicionar a peça à sacola')).toBeDisabled();

        await click(within(pieces).getByRole('button', { name: 'Algodão Egípcio' }));
        await click(button('Adicionar a peça à sacola'));
        expect(within(await bag()).getByText('Camiseta Algodão Egípcio, Preto, P na sacola.')).toBeInTheDocument();
        expect(shop.contents()).toEqual({ [EGYPTIAN_BLACK_P]: 1 });
    });

    it('adds the week once: what is already in the bag counts', async () => {
        renderStore('/loja');
        await click(await screen.findByRole('button', { name: 'Adicionar as 5 peças à sacola' }));
        await bag();
        const week = { [MODAL_NAVY_M]: 1, [EGYPTIAN_NAVY_M]: 2, [POLO_BLACK_M]: 1, [POLO_NAVY_M]: 1 };
        expect(shop.contents()).toEqual(week);

        await click(button('Fechar'));
        expect(screen.getByText('Esta semana já está na sua sacola.')).toBeInTheDocument();
        await click(button('Ver sacola'));
        await bag();
        expect(shop.contents()).toEqual(week);

        // One piece leaves: only that one is missing.
        await click(button('Remover Polo Piquet Pima Lisa, Preto, M'));
        await screen.findByText('Polo Piquet Pima Lisa, Preto, M saiu da sacola.');
        await click(button('Fechar'));
        expect(screen.getByText('4 peças desta semana já estão na sua sacola.')).toBeInTheDocument();
        await click(button('Adicionar a peça que falta'));
        await bag();
        expect(shop.contents()).toEqual(week);
    });

    it('finishes from the bag a week that stopped halfway', async () => {
        renderStore('/loja');
        const addWeek = await screen.findByRole('button', { name: 'Adicionar as 5 peças à sacola' });
        shop.failNext(null, null, 503, 503); // new cart and first piece go through; the second piece fails twice
        await click(addWeek);
        const dialog = await bag();
        expect(within(dialog).getByRole('alert')).toHaveTextContent('Nem todas as peças entraram na sacola.');
        expect(shop.contents()).toEqual({ [MODAL_NAVY_M]: 1 });

        await click(within(dialog).getByRole('button', { name: 'Tentar de novo' }));
        await waitFor(() => expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument());
        expect(shop.contents()).toEqual({ [MODAL_NAVY_M]: 1, [EGYPTIAN_NAVY_M]: 2, [POLO_BLACK_M]: 1, [POLO_NAVY_M]: 1 });
    });
});

describe('a link that brings the bag ready', () => {
    const link = (...pieces) => `/loja?sacola=${pieces.join(',')}`;
    const MADE = 'Sacola montada pelo link. Confira peça, cor e tamanho antes de finalizar.';
    const bagWith = (variantId, quantity) => {
        shop.carts.set('cart_old', { id: 'cart_old', state: 'open', lines: [{ id: 'l1', variantId, quantity }] });
        localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ id: 'cart_old' }));
    };

    it('opens the bag with the pieces in, and leaves paying to the shopper', async () => {
        const router = renderStore(link(`${EGYPTIAN_NAVY_M}-2`, MODAL_BLACK_G));
        const dialog = await bag();
        expect(await within(dialog).findByText(MADE)).toBeInTheDocument();
        expect(shop.contents()).toEqual({ [EGYPTIAN_NAVY_M]: 2, [MODAL_BLACK_G]: 1 });
        const pieces = within(within(dialog).getByRole('list', { name: 'Peças na sacola' })).getAllByRole('listitem');
        expect(pieces.map((piece) => piece.querySelector('.st-cart-line__name').textContent)).toEqual(['Camiseta Algodão Egípcio', 'Camiseta Tech Modal']);
        expect(pieces.map((piece) => piece.querySelector('.st-cart-line__options').textContent)).toEqual(['Azul Marinho · M', 'Preto · G']);
        expect(within(dialog).getByRole('button', { name: 'Finalizar compra' })).toBeEnabled();
        expect(shop.calls.filter((call) => call.url.endsWith('/checkout'))).toEqual([]);

        // The list is gone from the address: neither a reload nor "back" fills the bag again.
        expect(router.state.location.search).toBe('?sacola=1');
        expect(router.state.historyAction).toBe('REPLACE');
        await click(within(dialog).getByRole('button', { name: 'Fechar' }));
        expect(router.state.location.search).toBe('');
        expect(shop.writes()).toHaveLength(2);
    });

    it('shows neither the old bag nor the way to pay before the pieces are in', async () => {
        bagWith(POLO_NAVY_M, 1);
        let answerCatalog;
        const waiting = new Promise((resolve) => { answerCatalog = resolve; });
        vi.stubGlobal('fetch', async (url, init) => {
            if (url.startsWith('/api/store')) await waiting;
            return shop.fetch(url, init);
        });
        renderStore(link(EGYPTIAN_NAVY_M));
        const dialog = await bag();
        await screen.findByRole('button', { name: 'Abrir sacola, 1 peça', hidden: true });
        expect(within(dialog).getByText('Montando a sacola do link…')).toBeInTheDocument();
        expect(within(dialog).queryByRole('list')).not.toBeInTheDocument();
        expect(within(dialog).queryByRole('button', { name: 'Finalizar compra' })).not.toBeInTheDocument();

        answerCatalog();
        await within(dialog).findByText(MADE);
        expect(within(dialog).getByText('O que já estava na sua sacola continua aqui.')).toBeInTheDocument();
        expect(shop.contents()).toEqual({ [POLO_NAVY_M]: 1, [EGYPTIAN_NAVY_M]: 1 });
    });

    it('opened again, buys nothing twice', async () => {
        bagWith(EGYPTIAN_NAVY_M, 2);
        renderStore(link(`${EGYPTIAN_NAVY_M}-2`));
        expect(await screen.findByText(MADE)).toBeInTheDocument();
        expect(shop.writes()).toEqual([]);
        expect(screen.queryByText(/já estava na sua sacola/)).not.toBeInTheDocument();
    });

    it('says what sold out, what has fewer units and what does not exist', async () => {
        renderStore(link(MODAL_BLACK_M_SOLD_OUT, `${POLO_BLACK_M}-5`, 123));
        expect(await screen.findByText([
            'Camiseta Tech Modal, Preto, M: esgotou e ficou de fora.',
            'Polo Piquet Pima Lisa, Preto, M: só há 1 em estoque.',
            'O link pede algo que não existe na loja, e isso ficou de fora.',
        ].join(' '))).toBeInTheDocument();
        expect(shop.contents()).toEqual({ [POLO_BLACK_M]: 1 });
    });

    it('with everything sold out, says so and shows the way to the pieces', async () => {
        const router = renderStore(link(MODAL_BLACK_M_SOLD_OUT));
        const dialog = await bag();
        expect(await within(dialog).findByText('Camiseta Tech Modal, Preto, M: esgotou e ficou de fora.')).toBeInTheDocument();
        expect(within(dialog).queryByText(MADE)).not.toBeInTheDocument();
        expect(shop.carts.size).toBe(0);
        await click(within(dialog).getByRole('link', { name: 'Ver as peças' }));
        expect(router.state.location).toMatchObject({ search: '', hash: '#pecas' });
    });

    it.each([
        ['the catalog', 'A loja não respondeu agora.', () => shop.setCatalogDown(true), () => shop.setCatalogDown(false)],
        ['the bag', 'Sem conexão com a loja.', () => shop.failNext('network', 'network'), () => {}],
    ])('keeps the link when %s does not answer, and finishes on "Tentar de novo"', async (_what, reason, fail, recover) => {
        fail();
        const address = link(`${EGYPTIAN_NAVY_M}-2`);
        const router = renderStore(address);
        const dialog = await bag();
        const alert = await within(dialog).findByRole('alert');
        expect(alert).toHaveTextContent(`Não conseguimos montar a sacola do link. ${reason}`);
        expect(within(dialog).queryByText('Sua sacola está vazia.')).not.toBeInTheDocument();
        expect(router.state.location.search).toBe(address.replace('/loja', ''));

        recover();
        await click(within(alert).getByRole('button', { name: 'Tentar de novo' }));
        expect(await within(dialog).findByText(MADE)).toBeInTheDocument();
        expect(shop.contents()).toEqual({ [EGYPTIAN_NAVY_M]: 2 });
    });
});

describe('/loja/:handle', () => {
    it('asks for the size instead of choosing one, and sells nothing until then', async () => {
        renderStore(EGYPTIAN);
        await screen.findByRole('heading', { level: 1, name: 'Camiseta Algodão Egípcio' });
        const sizes = screen.getByRole('group', { name: /Tamanho/ });
        expect(within(sizes).queryByRole('button', { pressed: true })).not.toBeInTheDocument();
        expect(within(sizes).getByRole('button', { name: /^M\s*\(esgotado\)$/ })).toBeDisabled();

        await click(button('Escolha o tamanho'));
        expect(screen.getByRole('alert')).toHaveTextContent('Escolha um tamanho para adicionar.');
        expect(within(sizes).getByRole('button', { name: 'P' })).toHaveFocus();
        expect(shop.writes()).toEqual([]);

        await click(within(sizes).getByRole('button', { name: 'P' }));
        expect(button('Adicionar tamanho P à sacola')).toBeEnabled();
        expect(screen.getByText('Últimas unidades neste tamanho.')).toBeInTheDocument();
    });

    it('says where the sold-out sizes exist, and goes there', async () => {
        renderStore(EGYPTIAN);
        await screen.findByRole('heading', { level: 1 });
        expect(screen.getByText(/Esgotado em preto: M e G\./)).toBeInTheDocument();
        await click(button('Em azul marinho há M e G'));
        expect(button('Azul Marinho')).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByRole('img', { name: 'Camiseta Algodão Egípcio em azul marinho, frente' })).toBeInTheDocument();
    });

    it('clears a size the new color does not have, and says so', async () => {
        renderStore(`${MODAL}?variante=${MODAL_NAVY_M}`);
        await screen.findByRole('heading', { level: 1 });
        expect(button('M')).toHaveAttribute('aria-pressed', 'true');
        await click(button('Preto'));
        expect(screen.getByText('Em preto, o tamanho M está esgotado. Escolha outro.')).toBeInTheDocument();
        expect(button('Escolha o tamanho')).toBeInTheDocument();
    });

    it('keeps the choice in the address', async () => {
        const router = renderStore(`${EGYPTIAN}?utm_source=instagram`);
        await screen.findByRole('heading', { level: 1 });
        await click(button('Azul Marinho'));
        expect(router.state.location.search).toBe('?utm_source=instagram&cor=Azul+Marinho');
        await click(button('M'));
        expect(router.state.location.search).toBe(`?utm_source=instagram&variante=${EGYPTIAN_NAVY_M}`);
        expect(router.state.historyAction).toBe('REPLACE');
    });

    it('explains a link to a sold-out piece instead of opening on another', async () => {
        renderStore(`${MODAL}?variante=${MODAL_BLACK_M_SOLD_OUT}`);
        await screen.findByRole('heading', { level: 1 });
        expect(screen.getByText('Preto M esgotou. Escolha outro tamanho ou cor.')).toBeInTheDocument();
        expect(button('Preto')).toHaveAttribute('aria-pressed', 'true');
        expect(button('Escolha o tamanho')).toBeInTheDocument();
    });

    it('adds the chosen piece, confirms it in the bag and gives the focus back', async () => {
        renderStore(`${MODAL}?variante=${MODAL_NAVY_M}`);
        await screen.findByRole('heading', { level: 1 });
        await click(button('Adicionar tamanho M à sacola'));
        const dialog = await bag();
        expect(within(dialog).getByText('Camiseta Tech Modal, Azul Marinho, M na sacola.')).toBeInTheDocument();
        expect(shop.writes()).toEqual([[MODAL_NAVY_M, 1]]);
        expect(within(dialog).getByRole('button', { name: 'Finalizar compra' })).toBeEnabled();
        // The only unit is in the bag: no more of it, here or on the page.
        expect(within(dialog).getByRole('button', { name: 'Aumentar quantidade' })).toBeDisabled();
        // The line shows the navy photo, not the product's first one (black).
        expect(dialog.querySelector('.st-cart-line img').src).toMatch(/tech-modal-11/);

        await click(within(dialog).getByRole('button', { name: 'Fechar' }));
        expect(button('Adicionar tamanho M à sacola')).toHaveFocus();
        await click(button('Adicionar tamanho M à sacola'));
        expect(await screen.findByRole('alert')).toHaveTextContent('Você já tem na sacola todas as unidades disponíveis deste tamanho.');
        expect(shop.contents()).toEqual({ [MODAL_NAVY_M]: 1 });
    });

    it('adds up when the same piece is added twice', async () => {
        renderStore(`${EGYPTIAN}?variante=${EGYPTIAN_NAVY_M}`);
        await screen.findByRole('heading', { level: 1 });
        for (const quantity of [1, 2]) {
            await click(button('Adicionar tamanho M à sacola'));
            await bag();
            expect(shop.contents()).toEqual({ [EGYPTIAN_NAVY_M]: quantity });
            await click(button('Fechar'));
        }
    });

    it('shows a failure next to the button, and works on the next tap', async () => {
        renderStore(`${MODAL}?variante=${MODAL_NAVY_M}`);
        await screen.findByRole('heading', { level: 1 });
        shop.failNext('network', 'network');
        await click(button('Adicionar tamanho M à sacola'));
        expect(await screen.findByRole('alert')).toHaveTextContent('Não conseguimos adicionar. Sem conexão com a loja.');
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

        await click(button('Adicionar tamanho M à sacola'));
        await bag();
        expect(shop.contents()).toEqual({ [MODAL_NAVY_M]: 1 });
    });

    it('closes the bag with "back" and stays on the page', async () => {
        const router = renderStore('/loja', `${MODAL}?variante=${MODAL_NAVY_M}`);
        await screen.findByRole('heading', { level: 1 });
        await click(button('Abrir sacola, vazia'));
        const dialog = await bag();
        expect(within(dialog).getByText('Sua sacola está vazia.')).toBeInTheDocument();
        expect(within(dialog).queryByRole('button', { name: 'Finalizar compra' })).not.toBeInTheDocument();

        await act(() => router.navigate(-1));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(router.state.location.pathname).toBe(MODAL);

        // From the empty bag to the pieces, without the bag coming back on "back".
        await click(button('Abrir sacola, vazia'));
        await click(within(await bag()).getByRole('link', { name: 'Ver as peças' }));
        expect(await screen.findByRole('heading', { level: 1, name: /Básicos/ })).toBeInTheDocument();
        await act(() => router.navigate(-1));
        expect(router.state.location.search).not.toMatch(/sacola/);
    });

    it('suggests a size, never sells the old one, and switches color on request', async () => {
        renderStore(EGYPTIAN);
        await screen.findByRole('heading', { level: 1 });
        await click(button('P'));
        await click(button('Qual meu tamanho?'));
        await click(button('Sugerir tamanho'));
        expect(screen.getByLabelText('Altura (cm)')).toHaveFocus();

        await userEvent.type(screen.getByLabelText('Altura (cm)'), '176');
        await userEvent.type(screen.getByLabelText('Peso (kg)'), '72');
        await click(button('Sugerir tamanho'));
        // Black M is sold out: the P chosen before must not stay behind the button.
        expect(screen.getByText(/Sugestão: M\./)).toBeInTheDocument();
        expect(button('Escolha o tamanho')).toBeInTheDocument();

        await click(button('Escolher azul marinho M'));
        expect(button('Azul Marinho')).toHaveAttribute('aria-pressed', 'true');
        expect(button('M')).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByText('Tamanho M em azul marinho.').closest('[tabindex="-1"]')).toHaveFocus();
    });

    it.each([
        [EGYPTIAN, 'Quando uma camiseta é o suficiente.', '93% algodão egípcio, 7% elastano'],
        [MODAL, 'O conforto que faz querer repetir.', '91% modal, 9% elastano'],
        [POLO, 'Elegante sem estar formal.', '95% algodão Pima, 5% elastano'],
    ])('tells about the piece and shows the composition the partners decided, in one layout (%s)', async (path, title, composition) => {
        renderStore(path);
        await screen.findByRole('heading', { level: 1 });
        const about = screen.getByRole('region', { name: 'Sobre a peça' });
        expect(within(about).getByRole('heading', { level: 3 })).toHaveTextContent(title);
        const { description } = shop.products.find((product) => path.endsWith(product.handle));
        expect([...about.querySelectorAll('p')].map((paragraph) => paragraph.textContent)).toEqual(description);
        const row = within(about).getByText('Composição', { selector: 'dt' }).closest('div');
        expect(within(row).getByText(composition, { selector: 'dd' })).toBeInTheDocument();
    });

    it('shows a not-found page for an unknown handle', async () => {
        renderStore('/loja/nao-existe');
        expect(await screen.findByRole('heading', { level: 1, name: 'Peça não encontrada' })).toBeInTheDocument();
    });

    it('starts at the title of the piece after a tap on its card, but not on the first load', async () => {
        renderStore('/loja');
        const card = await screen.findByRole('heading', { level: 3, name: 'Camiseta Tech Modal' });
        expect(document.body).toHaveFocus();
        await click(within(card).getByRole('link'));
        expect(await screen.findByRole('heading', { level: 1, name: 'Camiseta Tech Modal' })).toHaveFocus();
    });
});

describe('Veja em você', () => {
    const tryOn = `/try-on?loja=camiseta-tech-modal-trabalho&cor=Azul+Marinho&tamanho=M`;

    it('says an account is needed before leaving the store, and takes the piece along', async () => {
        renderStore(`${MODAL}?variante=${MODAL_NAVY_M}`);
        await screen.findByRole('heading', { level: 1 });
        await click(screen.getByRole('button', { name: /^Veja em você/ }));
        const dialog = screen.getByRole('dialog', { name: 'Veja em você' });
        expect(dialog).toHaveTextContent('O provador do John Styles precisa de uma conta.');
        expect(dialog).toHaveTextContent('Azul Marinho · M');
        expect(dialog).toHaveTextContent('Para comprar, você não precisa dessa conta.');
        expect(within(dialog).getByRole('link', { name: 'Entrar e provar' })).toHaveAttribute('href', tryOn);
    });

    it('goes straight to the try-on for whoever is signed in', async () => {
        auth.currentUser = { uid: 'u1' };
        renderStore(`${MODAL}?variante=${MODAL_NAVY_M}`);
        expect(await screen.findByRole('link', { name: /^Veja em você/ })).toHaveAttribute('href', tryOn);
    });
});
