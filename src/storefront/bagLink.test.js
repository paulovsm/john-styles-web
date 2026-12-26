import { describe, expect, it } from 'vitest';
import { matchBagLink, readBagLink } from './bagLink';
import { normalizeProduct } from './catalog';
import { STORE_FAQ } from './config';
import { rawEgyptian, rawModal, rawPolo } from './__fixtures__/storefront';

const EGYPTIAN_NAVY_M = 923535399; // 3 in stock
const MODAL_BLACK_G = 1029647695;
const MODAL_BLACK_M_SOLD_OUT = 1029647694;
const POLO_BLACK_M = 1029617775; // 1 in stock

describe('readBagLink', () => {
    it('reads pieces and quantities; without a quantity it is one', () => {
        expect(readBagLink(`${EGYPTIAN_NAVY_M}-2,${MODAL_BLACK_G}`)).toEqual([
            { variantId: EGYPTIAN_NAVY_M, quantity: 2 },
            { variantId: MODAL_BLACK_G, quantity: 1 },
        ]);
    });

    it('adds up a piece named twice and puts up with spaces and stray commas', () => {
        expect(readBagLink(` ${MODAL_BLACK_G}-1, ${MODAL_BLACK_G}-2,,`)).toEqual([{ variantId: MODAL_BLACK_G, quantity: 3 }]);
    });

    it('never asks for zero or an absurd number of units', () => {
        expect(readBagLink('7-0,8-999999999999999999999')).toEqual([{ variantId: 7, quantity: 1 }, { variantId: 8, quantity: 99 }]);
    });

    it('keeps an entry it cannot read, to tell the shopper about it', () => {
        expect(readBagLink('camiseta-preta,-3,12.5')).toEqual([{ variantId: null, quantity: 3 }]);
    });

    it('reads the example the store gives to assistants', () => {
        const { answer } = STORE_FAQ.find((item) => item.id === 'assistente');
        const [, example] = answer.match(/\/loja\?sacola=([\d,-]+)/);
        expect(answer).toContain('duas unidades da opção 123 e uma da 456');
        expect(readBagLink(example)).toEqual([{ variantId: 123, quantity: 2 }, { variantId: 456, quantity: 1 }]);
    });

    it('brings no list when the address only opens the bag, or says nothing', () => {
        for (const value of [null, '', '1']) expect(readBagLink(value)).toBeNull();
    });
});

describe('matchBagLink', () => {
    const products = [rawEgyptian, rawModal, rawPolo].map(normalizeProduct);
    const match = (value) => matchBagLink(readBagLink(value), products);

    it('finds the product of each piece, with the stock of the catalog', () => {
        expect(match(`${EGYPTIAN_NAVY_M}-2`)).toEqual({
            items: [{ productId: rawEgyptian.id, variantId: EGYPTIAN_NAVY_M, quantity: 2, stock: 3 }],
            problems: [],
        });
    });

    it('says what sold out, what has fewer units and what does not exist', () => {
        const { items, problems } = match(`${MODAL_BLACK_M_SOLD_OUT},${POLO_BLACK_M}-5,123,qualquer`);
        expect(items.map((item) => item.variantId)).toEqual([POLO_BLACK_M]);
        expect(problems).toEqual([
            'Camiseta Tech Modal, Preto, M: esgotou e ficou de fora.',
            'Polo Piquet Pima Lisa, Preto, M: só há 1 em estoque.',
            'O link pede algo que não existe na loja, e isso ficou de fora.',
        ]);
    });
});
