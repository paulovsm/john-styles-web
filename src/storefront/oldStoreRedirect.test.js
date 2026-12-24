import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { rawEgyptian, rawModal, rawPolo } from './__fixtures__/storefront';

const SCRIPT = readFileSync(join(import.meta.dirname, '../../public/loja-antiga.js'), 'utf8');
const OLD = 'https://loja.fleekauthority.com';
const NEW = 'https://fleekauthority.com/loja';

/** Runs the script as the page at `address` would. Returns where it sends the visitor, or null. */
function visit(address, { framed = false } = {}) {
    const { hostname, pathname, search } = new URL(address);
    let target = null;
    const location = { hostname, pathname, search, replace: (url) => { target = url; } };
    const window = {};
    window.self = window;
    window.top = framed ? {} : window;
    new Function('window', 'location', SCRIPT)(window, location);
    return target;
}

describe('public/loja-antiga.js, loaded by the old store', () => {
    it.each([rawEgyptian, rawModal, rawPolo])('takes the page of a piece to the same piece: $handle', ({ handle }) => {
        expect(visit(`${OLD}/produtos/${handle}/`)).toBe(`${NEW}/${handle}`);
        expect(visit(`https://fleekauthority.lojavirtualnuvem.com.br/produtos/${handle}`)).toBe(`${NEW}/${handle}`);
    });

    it('keeps the color, the size and the campaign of the link', () => {
        const { handle } = rawModal;
        expect(visit(`${OLD}/produtos/${handle}/?variant=1029647695&utm_source=instagram`))
            .toBe(`${NEW}/${handle}?variante=1029647695&utm_source=instagram`);
        expect(visit(`${OLD}/produtos/${handle}/?pf=mc&variant=1029647695`)).toBe(`${NEW}/${handle}?pf=mc&variante=1029647695`);
        expect(visit(`${OLD}/?utm_source=instagram`)).toBe(`${NEW}?utm_source=instagram`);
    });

    it.each([
        '/',
        '/produtos/',
        '/search/',
        '/camiseta-para-trabalhar/',
        '/camisa-polo-para-trabalhar/',
        '/primeiro-dia/',
        '/entrevista-de-emprego/',
        '/entrevista-de-emprego/roupas-para-entrevistas-de-trabalho-formal-corporativo/',
        '/entrevista-de-emprego/roupas-para-entrevistas-de-trabalho-profissional-moderno/',
        '/roupas-para-entrevistas-de-trabalho-ambiente-criativo/',
    ])('takes the showcase to the new store: %s', (path) => {
        expect(visit(OLD + path)).toBe(NEW);
    });

    it.each([
        '/checkout/v3/proxy/123/abc',
        '/checkout/v3/start/123',
        '/checkout/v3/success/123/abc',
        '/comprar/',
        '/account/login/',
        '/account/orders/123',
        '/politica-de-privacidade/',
        '/contato/',
        '/api/mcp',
        '/.well-known/ucp',
        '/produtos/uma-peca/avaliacoes',
        '/primeiro-dia/outra-coisa',
    ])('never touches %s', (path) => {
        expect(visit(OLD + path)).toBeNull();
    });

    it('does nothing outside the old store, nor in the preview of its panel', () => {
        for (const site of ['https://fleekauthority.com', 'https://www.fleekauthority.com', 'https://outra-loja.lojavirtualnuvem.com.br']) {
            expect(visit(`${site}/`)).toBeNull();
            expect(visit(`${site}/produtos/${rawModal.handle}/`)).toBeNull();
        }
        expect(visit(`${OLD}/`, { framed: true })).toBeNull();
    });
});
