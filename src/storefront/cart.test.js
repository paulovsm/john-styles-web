import { describe, expect, it } from 'vitest';
import { canCheckout, cartBlockers, lineMessage, normalizeCart, quantityInCart, remainingStock } from './cart';

// Shape captured from POST /carts/{id}/line-items on 2026-12-20.
const rawLine = (overrides = {}) => ({
    id: '3806051022',
    product_id: 212447909,
    variant_id: 923535399,
    name: 'Camiseta Algodão Egípcio Masculina | Elegância Clássica com Estrutura Refinada',
    variant_options: [{ value: 'Azul Marinho' }, { value: 'M' }],
    image: { id: 1, src: 'https://cdn/x-1024-1024.png', width: 550, height: 700 },
    quantity: 1,
    instructions: { can_remove: true, can_update_quantity: true },
    cost: { unit_price: '139.90', subtotal: '139.90', discount: '0.00', total: '139.90' },
    availability: { status: 'available', available_quantity: 3 },
    ...overrides,
});

const rawCart = (lines) => ({
    cart: {
        id: 'cart_abc',
        currency: 'BRL',
        total_quantity: lines.reduce((sum, line) => sum + line.quantity, 0),
        cost: { subtotal: '139.90', discount: '0.00', shipping: null, total: '139.90' },
        line_items: lines,
    },
});

describe('normalizeCart', () => {
    it('reshapes the API cart', () => {
        const cart = normalizeCart(rawCart([rawLine()]));
        expect(cart).toMatchObject({ id: 'cart_abc', totalQuantity: 1, subtotal: 139.9, total: 139.9 });
        expect(cart.lines[0]).toMatchObject({
            id: '3806051022',
            name: 'Camiseta Algodão Egípcio Masculina',
            options: ['Azul Marinho', 'M'],
            unitPrice: 139.9,
            availableQuantity: 3,
            status: 'available',
        });
    });

    it('returns null for an answer without a cart id', () => {
        expect(normalizeCart({ cart: {} })).toBeNull();
        expect(normalizeCart(null)).toBeNull();
    });
});

describe('checkout guard', () => {
    it('allows checkout when every line is available', () => {
        expect(canCheckout(normalizeCart(rawCart([rawLine()])))).toBe(true);
    });

    it('blocks out-of-stock lines (the API accepts them silently)', () => {
        const cart = normalizeCart(rawCart([rawLine({ availability: { status: 'out_of_stock', available_quantity: 0 } })]));
        expect(cartBlockers(cart)).toHaveLength(1);
        expect(canCheckout(cart)).toBe(false);
        expect(lineMessage(cart.lines[0])).toMatch(/Esgotou/);
    });

    it('blocks quantities above stock', () => {
        const cart = normalizeCart(rawCart([rawLine({ quantity: 10, availability: { status: 'insufficient_stock', available_quantity: 3 } })]));
        expect(canCheckout(cart)).toBe(false);
        expect(lineMessage(cart.lines[0])).toBe('Só há 3 unidades disponíveis. Ajuste a quantidade para finalizar.');
    });

    it('an empty cart cannot check out', () => {
        expect(canCheckout(normalizeCart(rawCart([])))).toBe(false);
        expect(canCheckout(null)).toBe(false);
    });
});

describe('remainingStock', () => {
    const cart = normalizeCart(rawCart([rawLine({ quantity: 2 })]));

    it('subtracts what is already in the cart', () => {
        expect(quantityInCart(cart, 923535399)).toBe(2);
        expect(remainingStock({ id: 923535399, available: true, stock: 3 }, cart)).toBe(1);
        expect(remainingStock({ id: 923535399, available: true, stock: 2 }, cart)).toBe(0);
    });

    it('is unlimited for unmanaged stock and zero for unavailable variants', () => {
        expect(remainingStock({ id: 1, available: true, stock: null }, cart)).toBe(Infinity);
        expect(remainingStock({ id: 1, available: false, stock: 5 }, cart)).toBe(0);
        expect(remainingStock(null, cart)).toBe(0);
    });
});
