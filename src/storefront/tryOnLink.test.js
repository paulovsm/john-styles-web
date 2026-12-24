import { describe, expect, it } from 'vitest';
import { afterSignIn, keepTryOn, readTryOnLink, storePagePath, tryOnPath } from './tryOnLink';

const piece = { handle: 'camiseta-tech-modal-trabalho', color: 'Azul Marinho', size: 'M' };
const search = '?loja=camiseta-tech-modal-trabalho&cor=Azul+Marinho&tamanho=M';

describe('a store piece in the address', () => {
    it('goes to the try-on and comes back the same', () => {
        expect(tryOnPath(piece)).toBe(`/try-on${search}`);
        expect(readTryOnLink(search)).toEqual(piece);
        expect(tryOnPath({ ...piece, size: null })).toBe('/try-on?loja=camiseta-tech-modal-trabalho&cor=Azul+Marinho');
    });

    it('follows the person through the sign-in steps and leads back to the try-on', () => {
        expect(keepTryOn('/login', search)).toBe(`/login${search}`);
        expect(keepTryOn('/verify-email', search)).toBe(`/verify-email${search}`);
        expect(afterSignIn(search)).toBe(`/try-on${search}`);
    });

    it('changes nothing for whoever did not come from the store', () => {
        for (const other of ['', undefined, '?utm_source=x', '?cor=Preto']) {
            expect(readTryOnLink(other)).toBeNull();
            expect(keepTryOn('/login', other)).toBe('/login');
            expect(afterSignIn(other)).toBe('/dashboard');
        }
    });

    it('cannot be used to send someone to another site after signing in', () => {
        for (const evil of ['https://evil.test', '//evil.test', '/\\evil.test', '../admin', 'javascript:alert(1)']) {
            const target = new URL(afterSignIn(`?loja=${encodeURIComponent(evil)}`), 'https://fleek.test');
            expect(target.origin + target.pathname).toBe('https://fleek.test/try-on');
            expect(new URL(storePagePath({ handle: evil }), 'https://fleek.test').origin).toBe('https://fleek.test');
        }
    });
});
