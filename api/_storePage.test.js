import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearStorefrontCache } from './_storefront.js';
import handler, { injectHead, resetTemplateCache } from './store-page.js';
import { rawEgyptian, rawModal, rawPolo } from '../src/storefront/__fixtures__/storefront.js';
import { normalizeProduct } from '../src/storefront/catalog.js';
import { PRODUCT_EDITORIAL, STORE_FAQ, STORE_HOME_HEADING } from '../src/storefront/config.js';
import { STORE_HOME_TITLE, STORE_ROBOTS, productPageMeta } from '../src/storefront/seo.js';
import { SERVER_TEXT_ID } from '../src/storefront/serverText.js';

// The page is built on dist/index.html, which only exists after a build. The
// source index.html has the same tags and the same root, so a copy of it takes
// that place in a folder of its own: these tests never depend on a build.
const project = mkdtempSync(join(tmpdir(), 'store-page-'));
mkdirSync(join(project, 'dist'));
copyFileSync('index.html', join(project, 'dist', 'index.html'));
afterAll(() => rmSync(project, { recursive: true }));

const SITE = 'https://fleekauthority.com';
const MODAL = 'camiseta-tech-modal-trabalho';
const jsonResponse = (body, status = 200) => ({ ok: status < 300, status, json: async () => body });
const catalogOf = (...data) => vi.fn(async () => jsonResponse({ data, pagination: { total_pages: 1 } }));

async function open(handle, { method = 'GET', headers = {} } = {}) {
    const res = {
        headers: {},
        setHeader(key, value) { this.headers[key] = value; },
        status(code) { this.code = code; return this; },
        send(body) { this.html = body; return this; },
    };
    await handler({ method, headers, query: handle === undefined ? {} : { handle } }, res);
    if (res.html) {
        const { document } = new JSDOM(res.html).window;
        res.document = document;
        res.text = document.getElementById(SERVER_TEXT_ID);
        const data = document.getElementById('page-structured-data');
        res.graph = data ? JSON.parse(data.textContent)['@graph'] : [];
    }
    return res;
}
const linksIn = (element) => [...element.querySelectorAll('a')].map((link) => [link.textContent, link.getAttribute('href')]);
const count = (html, pattern) => (html.match(pattern) || []).length;

beforeEach(() => {
    vi.spyOn(process, 'cwd').mockReturnValue(project);
    vi.stubGlobal('fetch', catalogOf(rawPolo, rawModal, rawEgyptian));
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
    clearStorefrontCache();
    resetTemplateCache();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
});

describe('/loja for a reader without JavaScript', () => {
    it('has the pieces, their prices and one link for each color and size in stock', async () => {
        const { code, headers, document, text } = await open();
        expect(code).toBe(200);
        expect(headers['Cache-Control']).toMatch(/s-maxage=60/);
        expect(document.title).toBe(STORE_HOME_TITLE);
        expect(text.querySelector('h1')).toHaveTextContent(STORE_HOME_HEADING);
        expect([...text.querySelectorAll('h3 a')].map((link) => link.textContent))
            .toEqual(['Camiseta Algodão Egípcio', 'Camiseta Tech Modal', 'Polo Piquet Pima Lisa']);
        expect(text).toHaveTextContent('R$ 169,90');
        expect(text).toHaveTextContent('R$ 249,99');
        expect(text).toHaveTextContent('16% OFF em 3+ peças');
        expect(text).toHaveTextContent('20% OFF em 5+ peças');
        expect(text).toHaveTextContent('3+ peças (16% OFF): R$ 142,72/peça');
        expect(text).toHaveTextContent('5+ peças (20% OFF): R$ 199,99/peça');
        const modal = linksIn(text).filter(([, href]) => href.startsWith(`/loja/${MODAL}?`));
        expect(modal).toEqual([
            ['Azul Marinho M', `/loja/${MODAL}?variante=1029647678`],
            ['Preto G', `/loja/${MODAL}?variante=1029647695`],
        ]);
    });

    it('answers every question the screen answers', async () => {
        const { text } = await open();
        STORE_FAQ.forEach(({ question, answer }) => {
            expect(text).toHaveTextContent(question);
            expect(text).toHaveTextContent(answer);
        });
    });

    it('sits beside the app root, hidden only while scripts run', async () => {
        const { document, text, html } = await open();
        expect(document.getElementById('root').children).toHaveLength(0);
        expect(document.getElementById('root').nextElementSibling).toBe(text);
        expect(html).toMatch(/<script>\(function\(c\)\{c\.add\('store-starting'\);setTimeout/);
        expect(html).toContain('.store-starting #store-static{display:none}');
    });
});

describe('/loja/:handle for a reader without JavaScript', () => {
    it('has price, stock by color and size, composition and what to know before buying', async () => {
        const { code, document, text } = await open(MODAL);
        expect(code).toBe(200);
        expect(document.title).toBe('Camiseta Tech Modal Masculina para Trabalho | Fleek Authority');
        expect(document.querySelector('link[rel="canonical"]').href).toBe(`${SITE}/loja/${MODAL}`);
        expect(text.querySelector('h1')).toHaveTextContent('Camiseta Tech Modal');
        expect(text).toHaveTextContent('R$ 169,90');
        expect(text).toHaveTextContent('5+ peças (20% OFF): R$ 135,92/peça');
        expect(text).toHaveTextContent('Em estoque: Azul Marinho M, Preto G.');
        expect(text).toHaveTextContent(/Esgotado: .*Azul Marinho P.*Preto M/);
        expect(text).toHaveTextContent('Camiseta masculina para trabalho');
        const { title, paragraphs } = PRODUCT_EDITORIAL[rawModal.id].about;
        [title, ...paragraphs].forEach((line) => expect(text).toHaveTextContent(line));
        expect(text).not.toHaveTextContent('Parece básica');
        expect(text).toHaveTextContent(/Composição\s*91% modal, 9% elastano/i);
        expect(text).toHaveTextContent('Posso devolver ou trocar?');
        expect(linksIn(text)).toContainEqual(['Polo Piquet Pima Lisa', `/loja/${rawPolo.handle}`]);
    });

    it('gives no unit count: the text is quoted long after it was read', async () => {
        const { text } = await open(MODAL);
        const stock = [...text.querySelectorAll('p')].map((line) => line.textContent).filter((line) => /estoque:|esgotado/i.test(line));
        expect(stock.length).toBeGreaterThan(0);
        stock.forEach((line) => expect(line).not.toMatch(/\d/));
    });

    it('describes each color and size on sale to search engines', async () => {
        const { graph } = await open(MODAL);
        const group = graph.find((node) => node['@type'] === 'ProductGroup');
        const inStock = group.hasVariant.filter((variant) => variant.offers.availability.endsWith('InStock'));
        expect(inStock.map((variant) => [variant.color, variant.size, variant.offers.price]))
            .toEqual([['Azul Marinho', 'M', '169.90'], ['Preto', 'G', '169.90']]);
    });

    it('answers 404, out of the index, for a piece that is not in the store', async () => {
        for (const handle of ['nao-existe', '../carts', 'com.ponto']) {
            const { code, headers, document, text, graph } = await open(handle);
            expect(code).toBe(404);
            expect(headers['Cache-Control']).toBe('no-store');
            expect(document.title).toBe('Peça não encontrada | Fleek Authority');
            expect(document.querySelector('meta[name="robots"]').content).toBe('noindex, nofollow');
            expect(text).toHaveTextContent('Peça não encontrada');
            expect(graph).toEqual([]);
        }
        expect(fetch).toHaveBeenCalledTimes(1);
    });
});

describe('who sells', () => {
    const SELLER = 'GLPV COMERCIO DE VESTUARIO LTDA · CNPJ 58.580.091/0001-61 · Av. Paulista, 726, conj. 1202, Bela Vista, São Paulo/SP, CEP 01310-910';

    it('closes every page without JavaScript, as the footer does on screen', async () => {
        for (const handle of [undefined, MODAL, 'nao-existe']) expect((await open(handle)).text).toHaveTextContent(SELLER);
        clearStorefrontCache();
        vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({}, 502)));
        const down = await open();
        expect(down.code).toBe(503);
        expect(down.text).toHaveTextContent(SELLER);
        expect(linksIn(down.text)).toContainEqual(['contato@fleekauthority.com', 'mailto:contato@fleekauthority.com']);
    });
});

describe('with the store API down', () => {
    it('answers 503 with no price, no stock and no product', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({}, 502)));
        for (const handle of [undefined, MODAL]) {
            const { code, headers, document, text, graph } = await open(handle);
            expect(code).toBe(503);
            expect(headers).toMatchObject({ 'Cache-Control': 'no-store', 'Retry-After': '300' });
            expect(document.querySelector('link[rel="canonical"]').href).toBe(`${SITE}/loja${handle ? `/${handle}` : ''}`);
            expect(text).toHaveTextContent('Loja indisponível');
            expect(text.textContent).not.toMatch(/R\$|Em estoque/);
            expect(JSON.stringify(graph)).not.toMatch(/ProductGroup|Offer|ItemList/);
        }
    });
});

describe('addresses and headers', () => {
    it('never takes the site address from the request', async () => {
        const { html } = await open(MODAL, { headers: { host: 'malicioso.example', 'x-forwarded-host': 'malicioso.example', 'x-forwarded-proto': 'javascript' } });
        expect(html).not.toMatch(/malicioso|javascript:/);
        expect(html).toContain(`<meta property="og:image" content="${SITE}/loja/${MODAL}/foto.png" />`);
    });

    it('serves share images from PUBLIC_SITE_URL and keeps the official canonical', async () => {
        vi.stubEnv('PUBLIC_SITE_URL', 'https://homologacao.example/');
        const { html } = await open(MODAL);
        expect(html).toContain(`content="https://homologacao.example/loja/${MODAL}/foto.png"`);
        expect(html).toContain(`<link rel="canonical" href="${SITE}/loja/${MODAL}" />`);
    });

    it('answers HEAD without a body and refuses other methods', async () => {
        expect((await open(undefined, { method: 'HEAD' })).html).toBe('');
        expect((await open(undefined, { method: 'POST' })).code).toBe(405);
    });
});

describe('injectHead', () => {
    const real = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
    const modalMeta = () => productPageMeta(normalizeProduct(rawModal));

    it('replaces the tags of the real index.html exactly once', () => {
        const html = injectHead(real, modalMeta(), SITE);
        for (const pattern of [/<title>/g, /name="description"/g, /name="robots"/g, /rel="canonical"/g, /property="og:title"/g,
            /property="og:url"/g, /property="og:image"/g, /name="twitter:title"/g, /name="twitter:image"/g, /id="page-structured-data"/g, /<\/head>/g]) {
            expect(count(html, pattern), String(pattern)).toBe(1);
        }
        expect(html).toContain(`content="${STORE_ROBOTS}"`);
        expect(html).not.toContain('Transforme seu estilo com John Styles</title>');
    });

    it('keeps dollar replacement patterns ($&, $\' and $`) in catalog text literal', () => {
        const product = normalizeProduct({ ...rawModal, seo_description: "Por R$ 139 $& mais R$'99 e $` fim" });
        const html = injectHead(real, productPageMeta(product), SITE);
        expect(count(html, /<\/head>/g)).toBe(1);
        expect(html).toContain('content="Por R$ 139 $&amp; mais R$&#039;99 e $` fim"');
    });

    it('escapes values and keeps the script tag from being closed early', () => {
        const html = injectHead(real, {
            ...modalMeta(),
            title: '"><script>alert(1)</script>',
            structuredData: { x: '</script><script>alert(1)</script>' },
        }, SITE);
        expect(html).not.toContain('<script>alert(1)</script>');
        expect(html).toContain('\\u003c/script>');
    });
});

describe('catalog text in the body', () => {
    it('is always text, never markup', async () => {
        vi.stubGlobal('fetch', catalogOf({ ...rawModal, name: '<img src=x onerror=alert(1)>', id: 999, description: '<p>Leve</p><script>alert(1)</script>' }));
        const { text } = await open(MODAL);
        expect(text.querySelector('script, img[onerror]')).toBeNull();
        expect(text.querySelector('h1')).toHaveTextContent('<img src=x onerror=alert(1)>');
    });
});
