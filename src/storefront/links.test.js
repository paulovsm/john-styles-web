import { describe, expect, it } from 'vitest';
import { normalizeProduct } from './catalog';
import { choicePath, readChoice, readTryOnLink, tryOnPath, withChoice } from './links';
import { rawEgyptian, rawModal } from './__fixtures__/storefront';

const modal = normalizeProduct(rawModal);
const egyptian = normalizeProduct(rawEgyptian);
const NAVY_M = 1029647678;
const BLACK_M_SOLD_OUT = 1029647694;
const ROYAL_M_SOLD_OUT = 1029647687;

const read = (query) => readChoice(modal, new URLSearchParams(query));

describe('readChoice', () => {
    it('never picks a size for the shopper', () => {
        expect(read('')).toEqual({ color: 'Azul Marinho', size: null, message: '' });
        expect(read('cor=Preto')).toEqual({ color: 'Preto', size: null, message: '' });
    });

    it('takes the piece a link names while it is in stock', () => {
        expect(read(`variante=${NAVY_M}`)).toEqual({ color: 'Azul Marinho', size: 'M', message: '' });
    });

    it('says what sold out and keeps the color when it still exists', () => {
        expect(read(`variante=${BLACK_M_SOLD_OUT}`)).toEqual({
            color: 'Preto', size: null, message: 'Preto M esgotou. Escolha outro tamanho ou cor.',
        });
        expect(read(`variante=${ROYAL_M_SOLD_OUT}`)).toEqual({
            color: 'Azul Marinho', size: null, message: 'Azul Royal M esgotou. Estas são as cores disponíveis.',
        });
    });

    it('explains an option that is gone and ignores a color that is not sold', () => {
        expect(read('variante=1').message).toBe('A opção deste link não existe mais. Escolha cor e tamanho.');
        expect(read('cor=Branco')).toEqual({ color: 'Azul Marinho', size: null, message: '' });
        expect(read('cor=%3Cb%3E')).toMatchObject({ color: 'Azul Marinho' });
    });
});

describe('addresses', () => {
    it('writes one parameter for the choice and keeps the others', () => {
        const from = new URLSearchParams('utm_source=instagram&cor=Preto&sacola=1');
        expect(withChoice(from, modal, { color: 'Azul Marinho', size: 'M' }).toString())
            .toBe(`utm_source=instagram&sacola=1&variante=${NAVY_M}`);
        expect(withChoice(`variante=${NAVY_M}`, modal, { color: 'Preto', size: null }).toString()).toBe('cor=Preto');
    });

    it('comes back to the same choice', () => {
        const [path, query] = choicePath(egyptian, { color: 'Azul Marinho', size: 'G' }).split('?');
        expect(path).toBe(`/loja/${egyptian.handle}`);
        expect(readChoice(egyptian, new URLSearchParams(query))).toEqual({ color: 'Azul Marinho', size: 'G', message: '' });
    });

    it('carries piece, color and size to the try-on, and reads them back', () => {
        const path = tryOnPath(modal, { color: 'Azul Marinho', size: 'M' });
        expect(path).toBe('/try-on?loja=camiseta-tech-modal-trabalho&cor=Azul+Marinho&tamanho=M');
        expect(readTryOnLink(new URLSearchParams(path.split('?')[1])))
            .toEqual({ handle: modal.handle, color: 'Azul Marinho', size: 'M' });
        expect(tryOnPath(modal, { color: 'Preto', size: null })).toBe('/try-on?loja=camiseta-tech-modal-trabalho&cor=Preto');
        expect(readTryOnLink(new URLSearchParams('foo=1'))).toBeNull();
    });
});
