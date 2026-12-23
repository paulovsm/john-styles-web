import { describe, expect, it } from 'vitest';
import { buildPhotoCleanupPrompt } from './_photoCleanup.js';
import { CATALOGUE_BACKGROUND } from '../src/utils/backgroundFlatten.js';

describe('buildPhotoCleanupPrompt', () => {
    it('asks for a pressed front-facing flat lay that still looks like a photo', () => {
        const prompt = buildPhotoCleanupPrompt();

        expect(prompt).toMatch(/front-facing flat lay/i);
        expect(prompt).toMatch(/fully extended, neatly arranged and well pressed/i);
        // Both extremes were rejected in tests with real garments.
        expect(prompt).toMatch(/minimal natural folds near the edges/i);
        expect(prompt).toMatch(/neither the crease-free perfection of a render nor the crumpled look/i);
        expect(prompt).toMatch(/never an illustration, drawing or 3D render/i);
    });

    it('asks for the exact flat backdrop the client flattens to', () => {
        const prompt = buildPhotoCleanupPrompt();

        expect(prompt).toContain(`exactly ${CATALOGUE_BACKGROUND},`);
        expect(prompt).toMatch(/no gradient/i);
        expect(prompt).toMatch(/do not add any shadow/i);
        expect(prompt).not.toMatch(/white background/i);
        // Asked for transparency, the model paints the chequerboard that
        // *represents* transparency in image editors — it ends up baked into
        // the photo. The flat backdrop is produced in code instead.
        expect(prompt).toMatch(/never draw a checkerboard/i);
        expect(prompt).not.toMatch(/transparent background/i);
    });

    it('locks colour, material and construction to the original', () => {
        const prompt = buildPhotoCleanupPrompt();

        // This photo feeds the virtual try-on, so a garment the model "improved"
        // produces a wrong look later.
        expect(prompt).toMatch(/exactly the same colour, without saturating, darkening/i);
        expect(prompt).toMatch(/suede stays suede, piqué stays piqué/i);
        expect(prompt).toMatch(/same buttons, in the original quantity/i);
        expect(prompt).toMatch(/same collar, cuffs, pockets/i);
    });

    it('forbids inventing labels, logos, text or brand names', () => {
        const prompt = buildPhotoCleanupPrompt();

        expect(prompt).toMatch(/never invent a label, logo or text/i);
        expect(prompt).toMatch(/illegible or not visible in the original photo must stay blank, illegible or absent/i);
        expect(prompt).toMatch(/never render a brand name/i);
        // The old clause pushed the model to redraw logos it could not read.
        expect(prompt).not.toMatch(/preserve every logo/i);
    });

    it('removes everything that is not the garment', () => {
        expect(buildPhotoCleanupPrompt())
            .toMatch(/remove any person, hand, hanger, surrounding environment and shadow/i);
    });

    it('names the garment when the catalogue knows the type', () => {
        const prompt = buildPhotoCleanupPrompt('blazer');

        expect(prompt).toContain('The garment in this photo is a blazer');
        // Regenerated, not cut out: the type line must not ask for a cut-out.
        expect(prompt).toMatch(/recreate only that item/i);
        expect(prompt).not.toMatch(/isolate/i);
    });

    it('does not press shoes and accessories flat', () => {
        // "Fully extended and well pressed" is about clothing; a sneaker or a
        // bag told the same comes out deformed.
        expect(buildPhotoCleanupPrompt('sneakers'))
            .toMatch(/shoe, bag, hat or other accessory, keep its natural three-dimensional shape/i);
    });

    it.each([undefined, null, '', '   ', 42])('stays generic for %p', (value) => {
        const prompt = buildPhotoCleanupPrompt(value);

        expect(prompt).not.toContain('The garment in this photo is');
        expect(prompt).toContain(CATALOGUE_BACKGROUND);
    });
});
