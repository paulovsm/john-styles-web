/**
 * "Qual meu tamanho?" — size suggestion from height and weight.
 *
 * ⚠️ PROVISIONAL TABLE. The Storefront API exposes no measurement chart, so
 * these bands are a reference for Brazilian men's T-shirt sizing, NOT the
 * official Fleek chart. Before production the Fleek team must replace them
 * with the real chart per product (chest width and length per size). Until
 * then the interface labels the result as a suggestion. A product with no
 * table entry gets no recommender at all.
 *
 * Weight decides width (chest); height decides length. Bands overlap on
 * purpose: inside an overlap, the fit preference breaks the tie.
 */

export const SIZE_GUIDE_IS_PROVISIONAL = true;

const DEFAULT_BANDS = Object.freeze([
    { size: 'P', weight: [0, 68], height: [0, 172] },
    { size: 'M', weight: [66, 78], height: [166, 180] },
    { size: 'G', weight: [76, 88], height: [174, 186] },
    { size: 'GG', weight: [86, 100], height: [180, 192] },
    { size: 'XG', weight: [98, 115], height: [184, 200] },
]);

/** Per-product override, keyed by product id. Empty: every product uses the default. */
const PRODUCT_BANDS = Object.freeze({});

export function bandsFor(productId) {
    return PRODUCT_BANDS[productId] || DEFAULT_BANDS;
}

export const HEIGHT_RANGE = Object.freeze({ min: 150, max: 205 });
export const WEIGHT_RANGE = Object.freeze({ min: 45, max: 140 });

export function validateMeasurements({ height, weight }) {
    const errors = {};
    const h = Number(height);
    const w = Number(weight);
    if (!Number.isFinite(h) || h < HEIGHT_RANGE.min || h > HEIGHT_RANGE.max) {
        errors.height = `Informe a altura em centímetros, entre ${HEIGHT_RANGE.min} e ${HEIGHT_RANGE.max}.`;
    }
    if (!Number.isFinite(w) || w < WEIGHT_RANGE.min || w > WEIGHT_RANGE.max) {
        errors.weight = `Informe o peso em quilos, entre ${WEIGHT_RANGE.min} e ${WEIGHT_RANGE.max}.`;
    }
    return errors;
}

const inBand = (value, [min, max]) => value >= min && value <= max;

/**
 * @param {{height:number, weight:number, fit?:'justo'|'regular'|'folgado', productId?:number, sizes?:string[]}} input
 *   sizes: the sizes the product is sold in; the result never names another.
 * @returns {{size:string, alternative:string|null, reason:string}|null}
 *   null when the measurements fall outside every band of the sold sizes.
 */
export function recommendSize({ height, weight, fit = 'regular', productId, sizes }) {
    const h = Number(height);
    const w = Number(weight);
    if (Object.keys(validateMeasurements({ height: h, weight: w })).length) return null;

    const bands = bandsFor(productId).filter((band) => !sizes || sizes.includes(band.size));
    if (bands.length === 0) return null;

    const byWeight = bands.map((band, index) => ({ band, index })).filter(({ band }) => inBand(w, band.weight));
    let index;
    if (byWeight.length === 0) {
        if (w < bands[0].weight[0]) index = 0;
        else if (w > bands[bands.length - 1].weight[1]) return null;
        else index = bands.findIndex((band) => w < band.weight[0]); // gap between bands: go up
    } else if (byWeight.length === 1) {
        index = byWeight[0].index;
    } else {
        // Overlap: tighter fit takes the smaller size, looser the larger.
        index = fit === 'justo' ? byWeight[0].index : byWeight[byWeight.length - 1].index;
        if (fit === 'regular') {
            // Regular fit: the band whose weight midpoint is closest.
            index = byWeight.reduce((best, entry) => {
                const mid = (entry.band.weight[0] + entry.band.weight[1]) / 2;
                const bestMid = (bands[best].weight[0] + bands[best].weight[1]) / 2;
                return Math.abs(w - mid) < Math.abs(w - bestMid) ? entry.index : best;
            }, byWeight[0].index);
        }
    }

    let reason = 'Pelo seu peso, este tamanho veste o tórax sem sobrar nem apertar.';
    const tallForSize = h > bands[index].height[1];
    if (tallForSize && index < bands.length - 1) {
        index += 1;
        reason = 'Subimos um tamanho pela sua altura, para a barra não ficar curta.';
    }
    if (fit === 'folgado' && byWeight.length <= 1 && !tallForSize && index < bands.length - 1) {
        index += 1;
        reason = 'Um tamanho acima, porque você prefere caimento com folga.';
    }

    const size = bands[index].size;
    let alternative = null;
    if (fit !== 'folgado' && index < bands.length - 1 && inBand(w, bands[index + 1].weight)) {
        alternative = bands[index + 1].size;
    } else if (fit !== 'justo' && index > 0 && inBand(w, bands[index - 1].weight) && !tallForSize) {
        alternative = bands[index - 1].size;
    }
    return { size, alternative, reason };
}
