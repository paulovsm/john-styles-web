import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const { rewrites } = JSON.parse(readFileSync(join(process.cwd(), 'vercel.json'), 'utf8'));

/** What Vercel does with an address that is no file: the first rule that fits. */
function ruleFor(path) {
    const fits = ({ source }) => new RegExp(`^${source.replace(/:\w+/g, '([^/]+)').replace(/\./g, '\\.').replace('(\\.*)', '(.*)')}$`).test(path);
    return rewrites.find(fits)?.destination;
}

describe('page addresses (vercel.json, also read by server.js)', () => {
    it('sends the store to its server pages, with or without a final slash', () => {
        expect(ruleFor('/loja')).toBe('/api/store-page');
        expect(ruleFor('/loja/')).toBe('/api/store-page');
        expect(ruleFor('/loja/camiseta-tech-modal-trabalho')).toBe('/api/store-page?handle=:handle');
        expect(ruleFor('/loja/camiseta-tech-modal-trabalho/')).toBe('/api/store-page?handle=:handle');
        expect(ruleFor('/loja/camiseta-tech-modal-trabalho/foto.png')).toBe('/api/store-photo?handle=:handle');
        expect(ruleFor('/lojas')).toBe('/index.html');
    });

    it('only points at functions that exist', () => {
        rewrites
            .map(({ destination }) => destination.match(/^\/api\/([\w-]+)/)?.[1])
            .filter(Boolean)
            .forEach((name) => expect(existsSync(join(process.cwd(), 'api', `${name}.js`)), name).toBe(true));
    });
});
