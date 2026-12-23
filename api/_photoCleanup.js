/**
 * Instruction for turning a wardrobe photo into a catalogue flat lay.
 *
 * The garment is regenerated, not cut out: laid flat, pressed and seen from
 * above, so every piece in the grid reads as part of one set. That gives the
 * model room to "improve" what it sees, which is why the fidelity clauses are
 * load-bearing, not boilerplate: this photo also feeds the virtual try-on, so
 * a changed colour or an invented label produces a wrong look later.
 *
 * The backdrop is painted, never requested as transparency — asked for a
 * cut-out, the model paints the chequerboard that represents one. The client
 * then flattens it to the exact colour (flattenOnBackground), so the hex here
 * must match CATALOGUE_BACKGROUND in src/utils/backgroundFlatten.js.
 */
const BASE_INSTRUCTION = [
    'Create a realistic catalogue photograph of the exact garment shown in this photo, as a front-facing flat lay seen from directly above.',

    'Lay the garment fully extended, neatly arranged and well pressed.',
    'Keep only minimal natural folds near the edges, so it reads as a real photo: neither the crease-free perfection of a render nor the crumpled look of a garment tossed down.',
    'It must be a realistic photograph, never an illustration, drawing or 3D render.',
    'If the item is a shoe, bag, hat or other accessory, keep its natural three-dimensional shape and proportions instead of flattening or pressing it.',

    'The background must be one flat, uniform, solid colour, exactly #F4F4F2, with no gradient, texture or vignette.',
    'Never draw a checkerboard or chequered pattern, and never draw anything that represents transparency.',
    'Do not add any shadow: no drop shadow, contact shadow or reflection.',
    'Remove any person, hand, hanger, surrounding environment and shadow from the original photo.',

    'Only the arrangement and the background may change; the garment must stay faithful to the original.',
    'Keep exactly the same colour, without saturating, darkening or lightening it.',
    'Keep the same texture and material: suede stays suede, piqué stays piqué.',
    'Keep the same pattern, print, cut and proportions.',
    'Keep the same buttons, in the original quantity and positions, and the same collar, cuffs, pockets and closures.',
    'Do not add, remove or invent any detail.',

    'Never invent a label, logo or text. Any that is illegible or not visible in the original photo must stay blank, illegible or absent.',
    'Never render a brand name.',

    'Keep the garment centred, fully inside the frame, with a small even margin of background around it.',
].join(' ');

/**
 * @param {string} [garmentType] canonical garment type, when the catalogue knows it
 * @returns {string}
 */
export function buildPhotoCleanupPrompt(garmentType) {
    const type = typeof garmentType === 'string' ? garmentType.trim() : '';
    if (!type) return BASE_INSTRUCTION;

    // Naming the garment keeps the model from isolating the wrong object when
    // the photo caught a hanger, a second item, or part of the person holding it.
    return `${BASE_INSTRUCTION} The garment in this photo is a ${type}; recreate only that item and leave out anything else in the photo.`;
}
