import { describe, it, expect } from 'vitest';
import { pickOutfitOfTheDay, isWeekdaySeed, todayKey, workCandidates } from './outfitOfTheDay';

const items = [
    { id: 't1', category: 'tops' },
    { id: 't2', category: 'tops' },
    { id: 'b1', category: 'bottoms' },
    { id: 'b2', category: 'bottoms' },
    { id: 's1', category: 'shoes' },
    { id: 'a1', category: 'accessories' },
];

describe('pickOutfitOfTheDay', () => {
    it('picks one item per available core category', () => {
        const outfit = pickOutfitOfTheDay(items, '2026-01-01');
        const cats = outfit.map((i) => i.category);
        expect(cats).toContain('tops');
        expect(cats).toContain('bottoms');
        expect(cats).toContain('shoes');
        expect(cats).not.toContain('accessories'); // only core categories
        expect(outfit).toHaveLength(3);
    });

    it('is stable for the same day and changes across days', () => {
        const a = pickOutfitOfTheDay(items, '2026-01-01').map((i) => i.id);
        const b = pickOutfitOfTheDay(items, '2026-01-01').map((i) => i.id);
        expect(a).toEqual(b);
        // Across many days at least one different selection appears.
        const days = ['2026-01-02', '2026-02-15', '2026-07-26', '2026-12-31'];
        const anyDifferent = days.some((d) => pickOutfitOfTheDay(items, d).map((i) => i.id).join() !== a.join());
        expect(anyDifferent).toBe(true);
    });

    it('skips missing categories gracefully', () => {
        const outfit = pickOutfitOfTheDay([{ id: 't1', category: 'tops' }], '2026-01-01');
        expect(outfit).toHaveLength(1);
        expect(outfit[0].id).toBe('t1');
    });

    it('returns empty for an empty wardrobe', () => {
        expect(pickOutfitOfTheDay([], '2026-01-01')).toEqual([]);
    });

    it('uses a suit as the bottom and outerwear slots without blocking a shirt', () => {
        const outfit = pickOutfitOfTheDay([
            { id: 'set1', type: 'suit', category: 'sets' },
            { id: 't1', type: 'shirt', category: 'tops' },
            { id: 's1', type: 'dress_shoes', category: 'shoes' },
            { id: 'o1', type: 'coat', category: 'outerwear' },
        ], '2026-01-01', { cold: true });

        expect(outfit.map((item) => item.id)).toEqual(['set1', 't1', 's1']);
    });

    it('does not add a separate top or bottom to a matching set', () => {
        const outfit = pickOutfitOfTheDay([
            { id: 'set1', type: 'matching_set', category: 'sets' },
            { id: 't1', type: 'polo', category: 'tops' },
            { id: 's1', type: 'sneakers', category: 'shoes' },
        ], '2026-01-01');

        expect(outfit.map((item) => item.id)).toEqual(['set1', 's1']);
    });

    describe('work context (weekdays)', () => {
        // Weeks of Mon-Fri and Sat-Sun seeds, so the hash covers many picks.
        const weekdays = [];
        const weekends = [];
        for (let day = 1; day <= 56; day++) {
            const seed = todayKey(new Date(2026, 1, day)); // Feb-Mar 2026, local
            (isWeekdaySeed(seed) ? weekdays : weekends).push(seed);
        }

        const casualWardrobe = [
            { id: 'shorts', type: 'shorts', category: 'bottoms', styles: ['Casual'] },
            { id: 'joggers', type: 'joggers', category: 'bottoms', styles: ['Casual'] },
            { id: 'leggings', type: 'leggings', category: 'bottoms', styles: ['Casual'] },
            { id: 'bermuda', name: 'Bermuda de sarja', category: 'bottoms', styles: ['Casual'] },
            { id: 'chinos', type: 'chinos', category: 'bottoms', styles: ['Smart casual'] },
            { id: 'tank', type: 'tank_top', category: 'tops', styles: ['Casual'] },
            { id: 'shirt', type: 'shirt', category: 'tops', styles: ['Smart casual'] },
            { id: 'sneakers', type: 'sneakers', category: 'shoes' },
            { id: 'coat', type: 'coat', category: 'outerwear' },
        ];
        const nonWork = ['shorts', 'joggers', 'leggings', 'bermuda', 'tank'];
        const ids = (outfit) => outfit.map((item) => item.id);

        it('derives weekday/weekend from the seed date', () => {
            expect(isWeekdaySeed('2026-12-14')).toBe(true); // Monday
            expect(isWeekdaySeed('2026-12-18')).toBe(true); // Friday
            expect(isWeekdaySeed('2026-12-19')).toBe(false); // Saturday
            expect(isWeekdaySeed('2026-12-20')).toBe(false); // Sunday
            expect(isWeekdaySeed('not-a-date')).toBe(false);
            expect(weekdays).toHaveLength(40);
            expect(weekends).toHaveLength(16);
        });

        it('todayKey uses the local calendar date', () => {
            expect(todayKey(new Date(2026, 11, 18, 23, 30))).toBe('2026-12-18');
            expect(todayKey(new Date(2026, 0, 5, 0, 5))).toBe('2026-01-05');
        });

        it('never picks shorts, joggers, leggings or tank tops on a weekday, even when the seed would', () => {
            // Without the filter these seeds do land on non-work pieces...
            const unfiltered = weekdays.flatMap((seed) =>
                ids(pickOutfitOfTheDay(casualWardrobe, seed, { workContext: false })));
            expect(unfiltered.some((id) => nonWork.includes(id))).toBe(true);

            // ...but the default weekday pick never does.
            for (const seed of weekdays) {
                const picked = ids(pickOutfitOfTheDay(casualWardrobe, seed));
                expect(picked.filter((id) => nonWork.includes(id))).toEqual([]);
                expect(picked).toEqual(expect.arrayContaining(['chinos', 'shirt', 'sneakers']));
            }
        });

        it('applies the filter before preferStyles and keeps the cold flag', () => {
            for (const seed of weekdays) {
                const picked = ids(pickOutfitOfTheDay(casualWardrobe, seed, {
                    cold: true,
                    preferStyles: ['casual'],
                }));
                expect(picked).toEqual(['chinos', 'shirt', 'sneakers', 'coat']);
            }
        });

        it('keeps preferStyles scoring among work-appropriate pieces', () => {
            const wardrobe = [
                { id: 'shorts', type: 'shorts', category: 'bottoms', styles: ['Formal'] },
                { id: 'jeans', type: 'jeans', category: 'bottoms', styles: ['Casual'] },
                { id: 'trousers', type: 'trousers', category: 'bottoms', styles: ['Formal'] },
            ];
            for (const seed of weekdays) {
                expect(ids(pickOutfitOfTheDay(wardrobe, seed, { preferStyles: ['formal'] })))
                    .toEqual(['trousers']);
            }
        });

        it('can pick shorts on weekends (current behavior preserved)', () => {
            const picked = weekends.flatMap((seed) => ids(pickOutfitOfTheDay(casualWardrobe, seed)));
            expect(picked).toContain('shorts');
            for (const seed of weekends) {
                expect(pickOutfitOfTheDay(casualWardrobe, seed))
                    .toEqual(pickOutfitOfTheDay(casualWardrobe, seed, { workContext: false }));
            }
        });

        it('falls back to the unfiltered pick when only non-work bottoms exist', () => {
            const onlyShorts = [
                { id: 'shorts', type: 'shorts', category: 'bottoms' },
                { id: 'shirt', type: 'shirt', category: 'tops' },
                { id: 'sneakers', type: 'sneakers', category: 'shoes' },
            ];
            expect(workCandidates([onlyShorts[0]])).toEqual([onlyShorts[0]]);
            for (const seed of weekdays) {
                expect(ids(pickOutfitOfTheDay(onlyShorts, seed))).toEqual(['shorts', 'shirt', 'sneakers']);
            }
        });

        it('is deterministic for the same weekday and still rotates across days', () => {
            const wardrobe = [
                ...casualWardrobe,
                { id: 'jeans', type: 'jeans', category: 'bottoms' },
                { id: 'trousers', type: 'trousers', category: 'bottoms' },
                { id: 'polo', type: 'polo', category: 'tops' },
            ];
            const first = ids(pickOutfitOfTheDay(wardrobe, '2026-12-16'));
            expect(ids(pickOutfitOfTheDay(wardrobe, '2026-12-16'))).toEqual(first);
            const looks = new Set(weekdays.map((seed) => ids(pickOutfitOfTheDay(wardrobe, seed)).join()));
            expect(looks.size).toBeGreaterThan(1);
        });

        it('lets callers override the context explicitly', () => {
            const picked = ids(pickOutfitOfTheDay(casualWardrobe, 'custom-seed', { workContext: true }));
            expect(picked.filter((id) => nonWork.includes(id))).toEqual([]);
        });
    });

    describe('profile', () => {
        const days = [];
        for (let day = 1; day <= 28; day++) days.push(todayKey(new Date(2026, 1, day)));
        const ids = (outfit) => outfit.map((item) => item.id);

        const wardrobe = [
            { id: 'red-tee', type: 'tshirt', category: 'tops', colors: ['Vermelho'] },
            { id: 'yellow-tee', type: 'tshirt', category: 'tops', colors: ['Amarelo'] },
            { id: 'white-tee', type: 'tshirt', category: 'tops', colors: ['Branco'] },
            { id: 'grey-tee', type: 'tshirt', category: 'tops', colors: ['Cinza'] },
            { id: 'jeans', type: 'jeans', category: 'bottoms', colors: ['Azul'] },
            { id: 'sneakers', type: 'sneakers', category: 'shoes', colors: ['Branco'] },
        ];

        it('never picks a disliked item while alternatives exist', () => {
            const profile = { dislikes: ['cores vivas'] };
            const unfiltered = days.map((seed) => ids(pickOutfitOfTheDay(wardrobe, seed))[1]);
            expect(unfiltered.some((id) => id === 'red-tee' || id === 'yellow-tee')).toBe(true);
            for (const seed of days) {
                expect(['white-tee', 'grey-tee']).toContain(ids(pickOutfitOfTheDay(wardrobe, seed, { profile }))[1]);
            }
        });

        it('falls back to the pre-profile candidates when dislikes empty a slot', () => {
            const onlyBright = wardrobe.filter((item) => item.id !== 'white-tee' && item.id !== 'grey-tee');
            const profile = { dislikes: ['cores vivas'] };
            for (const seed of days) {
                const top = ids(pickOutfitOfTheDay(onlyBright, seed, { profile }))[1];
                expect(['red-tee', 'yellow-tee']).toContain(top);
            }
        });

        it('applies dislikes after the weekday filter and keeps its fallback', () => {
            const items = [
                { id: 'shorts', type: 'shorts', category: 'bottoms' },
                { id: 'skinny', name: 'Calça skinny', type: 'jeans', category: 'bottoms' },
                { id: 'chinos', type: 'chinos', category: 'bottoms' },
            ];
            const profile = { dislikes: ['roupas justas'] };
            expect(ids(pickOutfitOfTheDay(items, '2026-12-16', { profile }))).toEqual(['chinos']);
            // Dislikes would empty the work candidates -> back to the work-filtered ones.
            expect(ids(pickOutfitOfTheDay(items.slice(0, 2), '2026-12-16', { profile }))).toEqual(['skinny']);
        });

        it('boosts favorite colors without making them mandatory', () => {
            const profile = { favoriteColors: ['Cinza'] };
            for (const seed of days) {
                expect(ids(pickOutfitOfTheDay(wardrobe, seed, { profile }))[1]).toBe('grey-tee');
            }
            const noGrey = wardrobe.filter((item) => item.id !== 'grey-tee');
            expect(pickOutfitOfTheDay(noGrey, days[0], { profile })).toHaveLength(3);
        });

        it('keeps preferStyles ahead of profile likes', () => {
            const items = [
                { id: 'grey-tee', type: 'tshirt', category: 'tops', colors: ['Cinza'], styles: ['Casual'] },
                { id: 'shirt', type: 'shirt', category: 'tops', colors: ['Branco'], styles: ['Formal'] },
            ];
            const outfit = pickOutfitOfTheDay(items, days[0], { profile: { favoriteColors: ['Cinza'] }, preferStyles: ['formal'] });
            expect(ids(outfit)).toEqual(['shirt']);
        });

        it('behaves as before without a profile', () => {
            for (const seed of days) {
                expect(pickOutfitOfTheDay(wardrobe, seed, { profile: {} })).toEqual(pickOutfitOfTheDay(wardrobe, seed));
            }
        });
    });

    describe('calendar occasion', () => {
        const weekday = '2026-12-16'; // Wednesday
        const saturday = '2026-12-19';
        const days = [];
        for (let day = 1; day <= 28; day++) days.push(todayKey(new Date(2026, 1, day)));
        const ids = (outfit) => outfit.map((item) => item.id);

        const wardrobe = [
            { id: 'shorts', type: 'shorts', category: 'bottoms' },
            { id: 'joggers', type: 'joggers', category: 'bottoms' },
            { id: 'trousers', type: 'trousers', category: 'bottoms' },
            { id: 'tee', type: 'tshirt', category: 'tops' },
            { id: 'shirt', type: 'shirt', category: 'tops' },
            { id: 'sneakers', type: 'sneakers', category: 'shoes' },
            { id: 'loafers', type: 'loafers', category: 'shoes' },
        ];

        it('esporte on a weekday allows (and favors) sport pieces', () => {
            const outfit = ids(pickOutfitOfTheDay(wardrobe, weekday, { occasion: 'esporte' }));
            expect(['shorts', 'joggers']).toContain(outfit[0]);
            expect(outfit.slice(1)).toEqual(['tee', 'sneakers']);
        });

        it('trabalho on a weekday keeps the work filter and favors work pieces', () => {
            for (const seed of days) {
                expect(ids(pickOutfitOfTheDay(wardrobe, seed, { occasion: 'trabalho' })))
                    .toEqual(['trousers', 'shirt', 'loafers']);
            }
        });

        it('trabalho turns the work filter on even on a weekend', () => {
            const casual = wardrobe.filter((item) => !['trousers'].includes(item.id))
                .concat({ id: 'jeans', type: 'jeans', category: 'bottoms' });
            expect(ids(pickOutfitOfTheDay(casual, saturday, { occasion: 'trabalho' }))[0]).toBe('jeans');
        });

        it('dressy occasions exclude sneakers and casual bottoms, with fallback', () => {
            for (const seed of days) {
                const outfit = ids(pickOutfitOfTheDay(wardrobe, seed, { occasion: 'festa', workContext: false }));
                expect(outfit).not.toContain('sneakers');
                expect(outfit).not.toContain('shorts');
                expect(outfit).not.toContain('joggers');
            }
            const onlySneakers = wardrobe.filter((item) => item.id !== 'loafers');
            expect(ids(pickOutfitOfTheDay(onlySneakers, weekday, { occasion: 'evento formal' }))).toContain('sneakers');
        });

        it('an explicit workContext still wins over the occasion', () => {
            const outfit = ids(pickOutfitOfTheDay(wardrobe, weekday, { occasion: 'esporte', workContext: true }));
            expect(outfit[0]).toBe('trousers');
        });

        it('no occasion (calendar not connected) keeps the previous behavior', () => {
            for (const seed of days) {
                expect(pickOutfitOfTheDay(wardrobe, seed, { occasion: undefined }))
                    .toEqual(pickOutfitOfTheDay(wardrobe, seed));
            }
        });
    });

    describe('temperature bands', () => {
        const saturday = '2026-12-19';
        const days = [];
        for (let day = 1; day <= 28; day++) days.push(todayKey(new Date(2026, 1, day)));
        const ids = (outfit) => outfit.map((item) => item.id);

        const wardrobe = [
            { id: 'shorts', type: 'shorts', category: 'bottoms' },
            { id: 'jeans', type: 'jeans', category: 'bottoms' },
            { id: 'tee', type: 'tshirt', category: 'tops' },
            { id: 'shirt', type: 'shirt', category: 'tops' },
            { id: 'sneakers', type: 'sneakers', category: 'shoes' },
            { id: 'boots', type: 'boots', category: 'shoes' },
            { id: 'coat', type: 'coat', category: 'outerwear' },
            { id: 'sweater', type: 'sweater', category: 'outerwear' },
            { id: 'blazer', type: 'blazer', category: 'outerwear' },
            { id: 'vest', type: 'vest', category: 'outerwear' },
        ];

        it('hot never adds outerwear and favors light pieces', () => {
            for (const seed of days) {
                const outfit = pickOutfitOfTheDay(wardrobe, seed, { tempC: 31 });
                expect(outfit.map((item) => item.category)).not.toContain('outerwear');
                expect(ids(outfit)).toContain('tee');
                expect(ids(outfit)).not.toContain('boots');
            }
        });

        it('hot deprioritizes a suit, which would also fill the outerwear slot', () => {
            const items = [
                { id: 'suit', type: 'suit', category: 'sets' },
                { id: 'trousers', type: 'trousers', category: 'bottoms' },
                { id: 'shirt', type: 'shirt', category: 'tops' },
            ];
            for (const seed of days) {
                expect(ids(pickOutfitOfTheDay(items, seed, { tempC: 30 }))[0]).toBe('trousers');
            }
        });

        it('cold excludes shorts (even on a weekend) and prefers warm outerwear over blazer/vest', () => {
            for (const seed of days) {
                const outfit = ids(pickOutfitOfTheDay(wardrobe, seed, { tempC: 12, workContext: false }));
                expect(outfit[0]).toBe('jeans');
                expect(['coat', 'sweater']).toContain(outfit[3]);
                expect(outfit[2]).toBe('boots');
            }
        });

        it('cold falls back to shorts when they are the only bottom', () => {
            const onlyShorts = wardrobe.filter((item) => item.id !== 'jeans');
            expect(ids(pickOutfitOfTheDay(onlyShorts, saturday, { tempC: 12 }))[0]).toBe('shorts');
        });

        it('mild adds no outerwear and keeps the weekend behavior', () => {
            for (const seed of days) {
                const outfit = pickOutfitOfTheDay(wardrobe, seed, { tempC: 22 });
                expect(outfit.map((item) => item.category)).not.toContain('outerwear');
            }
        });

        it('the legacy cold flag still works without tempC', () => {
            const outfit = pickOutfitOfTheDay(wardrobe, saturday, { cold: true });
            expect(outfit.map((item) => item.category)).toContain('outerwear');
            expect(ids(outfit)).not.toContain('shorts');
        });

        it('unknown temperature (geolocation denied) keeps the previous behavior', () => {
            for (const seed of days) {
                expect(pickOutfitOfTheDay(wardrobe, seed, { tempC: undefined, cold: false }))
                    .toEqual(pickOutfitOfTheDay(wardrobe, seed));
            }
        });
    });
});
