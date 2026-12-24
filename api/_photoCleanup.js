import { deriveCategory, normalizeGarmentType } from '../src/utils/garmentTaxonomy.js';

/**
 * Instruction for turning a wardrobe photo into a catalogue photo.
 *
 * The item is regenerated, not cut out, so every piece in the grid reads as
 * part of one set. That gives the model room to "improve" what it sees, which
 * is why the fidelity clauses are load-bearing, not boilerplate: this photo
 * also feeds the virtual try-on, so a changed colour or an invented label
 * produces a wrong look later.
 *
 * The type only changes how the item is arranged. Folds, backdrop, fidelity and
 * labels are the same for all of them and come last on purpose: Google's guide
 * for this model asks every edit to end with what must stay identical.
 *
 * The backdrop is painted, never requested as transparency — asked for a
 * cut-out, the model paints the chequerboard that represents one. The client
 * then flattens it to the exact colour (flattenOnBackground), so the hex here
 * must match CATALOGUE_BACKGROUND in src/utils/backgroundFlatten.js.
 */

// Fabric only. Told to lie flat and be pressed, a sneaker or a bag comes out
// deformed, so shoes and hard accessories get NATURAL_SHAPE instead.
const FLAT_LAY = [
    'Show it as a flat lay seen straight on from directly above, lying flat and the right way up, with no body volume inside it.',
    'Lay it fully extended, neatly arranged and well pressed.',
].join(' ');

const NATURAL_SHAPE = 'Keep its natural three-dimensional shape and proportions instead of flattening or pressing it.';

/** Keyed by taxonomy category, plus the types that need their own (see below). */
const ARRANGEMENTS = {
    tops: [
        FLAT_LAY,
        'Lay any sleeves straight and even at the sides without covering the body of the garment; rolled sleeves stay rolled.',
        'Keep the collar or neckline in its original shape.',
    ],
    knitwear: [
        FLAT_LAY,
        'Lay the sleeves straight and even at the sides, and any hood flat above the neckline.',
        'Smooth the knit without stretching it or pressing it thin: its stitches, ribbing and natural thickness stay visible.',
    ],
    outerwear: [
        FLAT_LAY,
        'Lay any sleeves straight and even at the sides, with the collar, lapels or hood in their original shape.',
        'Any padding, quilting, leather or heavy wool keeps its natural thickness instead of being pressed thin.',
    ],
    bottoms: [
        FLAT_LAY,
        'Lay the legs straight and parallel without overlapping, with the waistband level at the top.',
        'Keep the original rise, leg width, length and any turned-up hems, and add no centre crease that the photo does not show.',
    ],
    dresses: [
        FLAT_LAY,
        'Keep its original silhouette, fall and exact length instead of reshaping it to fill the frame.',
        'Any pleats, ruffles or layers fall naturally, and any straps, sleeves or legs lie straight and even.',
    ],
    sets: [
        FLAT_LAY,
        'Show every piece of the set that the photo shows, and no other, side by side at the same scale without overlapping.',
        'Lay sleeves straight at the sides, and legs straight and parallel.',
    ],
    shoes: [
        'Show the complete pair, one left and one right shoe, side by side, parallel and pointing the same way, both fully visible, from an angle that shows the same sides as the photo.',
        'If the photo shows only one shoe, complete the pair with its matching opposite foot.',
        NATURAL_SHAPE,
        'Keep the same toe shape, heel height, sole, shaft, and laces, straps or buckles.',
        'Visible wear such as creases, scuffs and marked soles stays; never make them look new.',
    ],
    belt: [
        'Lay the belt in one gentle, open curve, with the whole strap in view from buckle to tip and both faces of the strap showing.',
        'A face the photo does not show stays plain.',
        NATURAL_SHAPE,
        'Keep the shape and finish of the buckle, the strap width, the loops and the number of holes.',
    ],
    softAccessories: [
        FLAT_LAY,
        'Keep its full width and pattern in view.',
        'If the photo shows it knotted, it stays knotted.',
    ],
    accessories: [
        'Show it from a straight-on catalogue angle, facing the viewer, with every piece of it that the photo shows and any strap, handle or chain neatly arranged.',
        NATURAL_SHAPE,
        'Keep any dial, lens, stone or metal part exactly as it is.',
    ],
};

/** Types that go wrong in a different way from the rest of their category. */
const ARRANGEMENT_BY_TYPE = new Map([
    ['sweater', 'knitwear'],
    ['hoodie', 'knitwear'],
    ['sweatshirt', 'knitwear'],
    ['skirt', 'dresses'],
    ['dress', 'dresses'],
    ['jumpsuit', 'dresses'],
    ['belt', 'belt'],
    ['tie', 'softAccessories'],
    ['scarf', 'softAccessories'],
]);

// The form offers the cleanup before a type is picked or analysed, so this is
// an everyday path, not a fallback for bad input.
const ANY_ARRANGEMENT = [
    'Arrange it according to what it is.',
    `Clothing, tie or scarf: ${FLAT_LAY} Sleeves lie straight at the sides, legs parallel and the waistband level, at the original length and fall; a suit or matching set keeps every piece the photo shows, side by side.`,
    'Shoes: Show the complete pair, one left and one right shoe, with visible wear kept.',
    'Belt: Lay it in one gentle, open curve with the buckle and the tip in view.',
    'Any other accessory: Show it from a straight-on catalogue angle, facing the viewer.',
    'If the item is a shoe, belt, bag, hat or other solid accessory, keep its natural three-dimensional shape and proportions instead of flattening or pressing it.',
];

/** The approved standard, identical for every item. One paragraph per subject. */
const STANDARD = [
    [
        'Fabric keeps only minimal natural folds near the edges, so it reads as a real photo: neither the crease-free perfection of a render nor the crumpled look of a garment tossed down.',
        'It must be a realistic photograph, never an illustration, drawing or 3D render.',
    ],
    [
        'Keep the item centred, fully inside the frame, with a small even margin of background around it.',
        // The bans below are worded about the background only. Worded about the
        // whole picture, they also hit checked shirts, sheer fabric and the
        // sheen of leather, satin and metal.
        'The background must be one flat, uniform, solid, opaque colour, exactly #F4F4F2, with no gradient, texture, vignette or transparency checkerboard.',
        'Light the item softly and evenly, and do not add any shadow or reflection to the background, not even a soft contact shadow.',
        'Remove any person, hand, hanger, surrounding environment and shadow from the original photo.',
    ],
    [
        'Only the arrangement and the background may change; the item must stay faithful to the original, and fidelity wins over neatness.',
        'Show the same side as the photo: a photo of the back stays a back view.',
        'Keep exactly the same colour, without saturating, darkening or lightening it.',
        'A white or light item keeps its true colour and a crisp edge against the background, defined by its own hems, seams and folds.',
        'Keep the same texture and material: suede stays suede, piqué stays piqué, leather and satin keep their own sheen, sheer fabric stays see-through.',
        'Keep any pattern or print with the same motifs, scale, spacing and placement, and the same cut, length and proportions.',
        'Count the buttons, pockets and other small details in the photo first, then keep the same number in the same positions, with the same collar, cuffs and closures, fastened or open as shown.',
        'Smooth away wrinkles only: any pleats, gathers, crinkled weave, distressing, fading or visible wear belongs to the item and stays.',
        'Where a fold, an arm, another garment or the edge of the photo hides part of the item, continue the visible design plainly, with no new features.',
        'Do not add, remove or invent any detail.',
    ],
    [
        'A logo, print or text that is clearly legible in the photo stays exactly as it is.',
        'Never invent, complete or guess a label, logo, text or brand name, not even where such an item usually carries one.',
        'Any that is illegible or not visible in the original photo must stay blank, illegible or absent.',
    ],
];

/**
 * @param {string} [garmentType] garment type, when the form already knows it.
 *   Only ever selects one of the texts above: it comes from the client, so the
 *   raw value must not reach the prompt.
 * @returns {string}
 */
export function buildPhotoCleanupPrompt(garmentType) {
    const type = normalizeGarmentType(garmentType);
    const arrangement = ARRANGEMENTS[ARRANGEMENT_BY_TYPE.get(type) ?? deriveCategory(type)];

    // Naming the item keeps the model from recreating the wrong object when the
    // photo caught a hanger, a second item, or part of the person holding it.
    const subject = arrangement
        ? `The item is catalogued as ${type.replace(/^other_/, '').replaceAll('_', ' ')}; recreate only that item and leave out anything else in the photo.`
        : 'Recreate only the main item, the one the photo is about, and leave out anything else in the photo.';

    return [
        ['Create a realistic catalogue photograph of the exact item shown in this photo.', subject],
        arrangement ?? ANY_ARRANGEMENT,
        ...STANDARD,
    ].map((sentences) => sentences.join(' ')).join('\n\n');
}
