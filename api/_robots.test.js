import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Google renders the page like a browser, but only fetches what robots.txt
 * allows. When the catalog and post endpoints were blocked, the store rendered
 * as "Loja indisponível" and blog posts as a noindex 404.
 */
const groups = readFileSync(join(process.cwd(), 'public', 'robots.txt'), 'utf8')
    .split(/\n(?=User-agent:)/i)
    .filter((block) => /^User-agent:/im.test(block))
    .map((block) => ({
        agent: block.match(/^User-agent:\s*(.+)$/im)[1].trim(),
        rules: [...block.matchAll(/^(Allow|Disallow):\s*(\S+)$/gim)].map(([, type, path]) => ({ allow: /^allow$/i.test(type), path })),
    }));

/** The most specific (longest) matching rule wins; no match means allowed. */
function allowed(rules, url) {
    const [match] = rules
        .filter((rule) => url.startsWith(rule.path))
        .sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow));
    return match ? match.allow : true;
}

describe('robots.txt', () => {
    it('has a group for search crawlers in general and for OAI-SearchBot', () => {
        expect(groups.map((group) => group.agent)).toEqual(['OAI-SearchBot', '*']);
    });

    it.each(groups)('lets $agent fetch what public pages need to render', ({ rules }) => {
        expect(allowed(rules, '/loja')).toBe(true);
        expect(allowed(rules, '/api/store?op=products')).toBe(true);
        expect(allowed(rules, '/api/store?op=product&handle=camiseta-tech-modal-trabalho')).toBe(true);
        expect(allowed(rules, '/api/blog-post?slug=qualquer')).toBe(true);
        expect(allowed(rules, '/api/blog-posts?featured=true')).toBe(true);
    });

    it.each(groups)('keeps $agent out of everything else under /api/ and /admin/', ({ rules }) => {
        for (const url of ['/api/chat', '/api/gemini-image-generate', '/api/calendar-today', '/admin/blog', '/teste-novo-app/']) {
            expect(allowed(rules, url), url).toBe(false);
        }
    });
});
