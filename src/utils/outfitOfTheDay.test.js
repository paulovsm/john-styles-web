import { describe, it, expect } from 'vitest';
import { pickOutfitOfTheDay, pickNearTop, isWeekdaySeed, todayKey, workCandidates } from './outfitOfTheDay';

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
            // Independent of the runner's timezone: a Friday 23:30 in Brazil is
            // already Saturday in UTC, and the key must stay on the local Friday.
            const fridayNight = new Date(2026, 11, 18, 23, 30);
            fridayNight.toISOString = () => '2026-12-19T02:30:00.000Z';
            expect(todayKey(fridayNight)).toBe('2026-12-18');
            expect(isWeekdaySeed(todayKey(fridayNight))).toBe(true);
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

        it('"dia a dia" (no events / classifier fallback) keeps the daily rotation', () => {
            const casual = [
                { id: 'tee', type: 'tshirt', category: 'tops', occasions: ['dia a dia'] },
                { id: 'polo', type: 'polo', category: 'tops' },
                { id: 'jeans', type: 'jeans', category: 'bottoms' },
                { id: 'chinos', type: 'chinos', category: 'bottoms' },
                { id: 'sneakers', type: 'sneakers', category: 'shoes' },
                { id: 'loafers', type: 'loafers', category: 'shoes' },
            ];
            for (const seed of days) {
                expect(pickOutfitOfTheDay(casual, seed, { occasion: 'dia a dia' }))
                    .toEqual(pickOutfitOfTheDay(casual, seed));
            }
            const looks = new Set(days.map((seed) => ids(pickOutfitOfTheDay(casual, seed, { occasion: 'dia a dia' })).join()));
            expect(looks.size).toBeGreaterThan(1);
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

        // A +1 temperature nudge makes a piece come up more often (near-top
        // rotation), so these assert frequencies across the month.
        const count = (outfits, id) => outfits.filter((outfit) => ids(outfit).includes(id)).length;

        it('hot never adds outerwear and favors light pieces', () => {
            const outfits = days.map((seed) => pickOutfitOfTheDay(wardrobe, seed, { tempC: 31 }));
            for (const outfit of outfits) {
                expect(outfit.map((item) => item.category)).not.toContain('outerwear');
            }
            expect(count(outfits, 'tee')).toBeGreaterThan(count(outfits, 'shirt'));
            expect(count(outfits, 'boots')).toBeLessThan(count(outfits, 'sneakers'));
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
            const outfits = days.map((seed) => pickOutfitOfTheDay(wardrobe, seed, { tempC: 12, workContext: false }));
            for (const outfit of outfits) {
                expect(ids(outfit)[0]).toBe('jeans');
                expect(['coat', 'sweater']).toContain(ids(outfit)[3]);
            }
            expect(count(outfits, 'boots')).toBeGreaterThan(count(outfits, 'sneakers'));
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

    describe('scoring', () => {
        const days = [];
        for (let day = 1; day <= 28; day++) days.push(todayKey(new Date(2026, 1, day)));
        const ids = (outfit) => outfit.map((item) => item.id);

        it('picks the highest score and rotates near-top candidates by weight', () => {
            const items = ['a', 'b', 'c', 'd'];
            const scores = [5, 4, 2, 5];
            // Total weight is 3 + 1 + 3 = 7, so 70 consecutive hashes cover it 10 times.
            const picks = Array.from({ length: 70 }, (_, hash) => pickNearTop(items, scores, hash));
            expect(picks).not.toContain('c'); // 3 below the best
            const share = (id) => picks.filter((p) => p === id).length;
            expect(share('a')).toBe(share('d')); // equal scores rotate evenly
            expect(share('a')).toBeGreaterThan(share('b')); // a point behind: less often
            expect(share('b')).toBeGreaterThan(0);
            expect(pickNearTop([], [], 1)).toBeNull();
        });

        it('is stable within a day and rotates across days', () => {
            const items = [
                { id: 't1', type: 'tshirt', category: 'tops', colors: ['Branco'] },
                { id: 't2', type: 'polo', category: 'tops', colors: ['Preto'] },
                { id: 't3', type: 'shirt', category: 'tops', colors: ['Cinza'] },
                { id: 'b1', type: 'jeans', category: 'bottoms' },
                { id: 'b2', type: 'chinos', category: 'bottoms', colors: ['Bege'] },
                { id: 's1', type: 'sneakers', category: 'shoes' },
                { id: 's2', type: 'loafers', category: 'shoes' },
            ];
            // No signal separates these pieces, so they rotate evenly.
            const opts = { tempC: 22, profile: { favoriteColors: ['Azul'] } };
            for (const seed of days) {
                expect(pickOutfitOfTheDay(items, seed, opts)).toEqual(pickOutfitOfTheDay(items, seed, opts));
            }
            const looks = new Set(days.map((seed) => ids(pickOutfitOfTheDay(items, seed, opts)).join()));
            expect(looks.size).toBeGreaterThan(2);
        });

        it('prefers tops that coordinate with the picked bottom', () => {
            const items = [
                { id: 'red-pants', type: 'trousers', category: 'bottoms', colors: ['Vermelho'] },
                { id: 'green-tee', type: 'tshirt', category: 'tops', colors: ['Verde'] },
                { id: 'orange-tee', type: 'tshirt', category: 'tops', colors: ['Laranja'] },
                { id: 'white-tee', type: 'tshirt', category: 'tops', colors: ['Branco'] },
                { id: 'wine-tee', type: 'tshirt', category: 'tops', colors: ['Vinho'] },
            ];
            const tops = new Set(days.map((seed) => ids(pickOutfitOfTheDay(items, seed))[1]));
            expect([...tops].sort()).toEqual(['white-tee', 'wine-tee']);
        });

        it('treats jeans as neutral for coordination', () => {
            const items = [
                { id: 'jeans', type: 'jeans', category: 'bottoms', colors: ['Azul'] },
                { id: 'red-tee', type: 'tshirt', category: 'tops', colors: ['Vermelho'] },
            ];
            expect(ids(pickOutfitOfTheDay(items, days[0]))).toEqual(['jeans', 'red-tee']);
        });

        it('no longer lets "casual" match "smart casual"', () => {
            const items = [
                { id: 'smart', type: 'shirt', category: 'tops', styles: ['Smart casual'] },
                { id: 'casual', type: 'tshirt', category: 'tops', styles: ['Casual'] },
            ];
            for (const seed of days) {
                expect(ids(pickOutfitOfTheDay(items, seed, { preferStyles: ['casual', 'esportivo'] }))).toEqual(['casual']);
                expect(ids(pickOutfitOfTheDay(items, seed, { preferStyles: ['smart casual'] }))).toEqual(['smart']);
            }
        });

        it('a strong signal outweighs a soft one', () => {
            const items = [
                { id: 'formal-shirt', type: 'shirt', category: 'tops', styles: ['Formal'], colors: ['Branco'] },
                { id: 'fav-tee', type: 'tshirt', category: 'tops', styles: ['Casual'], colors: ['Azul'] },
            ];
            const opts = { preferStyles: ['formal'], profile: { favoriteColors: ['Azul'] } };
            for (const seed of days) {
                expect(ids(pickOutfitOfTheDay(items, seed, opts))).toEqual(['formal-shirt']);
            }
        });

        it('keeps set slot rules and every filter with scoring on', () => {
            const items = [
                { id: 'suit', type: 'suit', category: 'sets', styles: ['Formal'] },
                { id: 'shorts', type: 'shorts', category: 'bottoms', styles: ['Formal'] },
                { id: 'shirt', type: 'shirt', category: 'tops' },
                { id: 'shoes', type: 'dress_shoes', category: 'shoes' },
                { id: 'coat', type: 'coat', category: 'outerwear' },
            ];
            for (const seed of days) {
                expect(ids(pickOutfitOfTheDay(items, seed, { tempC: 10, preferStyles: ['formal'], workContext: true })))
                    .toEqual(['suit', 'shirt', 'shoes']);
            }
        });
    });
});
