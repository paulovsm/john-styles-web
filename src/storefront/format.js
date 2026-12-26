import { COST_PER_USE_PREMISE } from './config.js';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

/** "R$ 139,90". Returns '' for a missing price so nothing fake is ever rendered. */
export function formatPrice(value) {
    if (value === null || value === undefined || !Number.isFinite(Number(value))) return '';
    // Intl uses a no-break space after "R$"; keep it — it stops "R$" wrapping alone.
    return brl.format(Number(value));
}

export function formatPriceRange(min, max) {
    if (min === null || min === undefined) return '';
    if (max === null || max === undefined || max === min) return formatPrice(min);
    return `A partir de ${formatPrice(min)}`;
}

/**
 * Cost per use, with its premise spelled out. Rounded up to the cent so the
 * figure never undersells the real cost.
 */
export function costPerUse(price, { usesPerWeek, weeks } = COST_PER_USE_PREMISE) {
    const uses = usesPerWeek * weeks;
    if (!Number.isFinite(price) || price <= 0 || uses <= 0) return null;
    return { value: Math.ceil((price / uses) * 100) / 100, uses, usesPerWeek, weeks };
}

/** "2026-12-26" → "26/12". Read as text: a Date would shift the day with the time zone. */
function dayAndMonth(isoDate) {
    const match = /^\d{4}-(\d{2})-(\d{2})$/.exec(isoDate || '');
    return match ? `${match[2]}/${match[1]}` : '';
}

export function formatDeliveryWindow(option) {
    const { minDate, maxDate, dateLabel, minDays, maxDays } = option || {};
    const [from, to] = [dayAndMonth(minDate), dayAndMonth(maxDate)];
    if (from && to) return from === to ? `Chega em ${from}` : `Chega entre ${from} e ${to}`;
    if (dateLabel) return dateLabel;
    if (minDays === null || minDays === undefined) return '';
    if (maxDays === null || maxDays === undefined || maxDays === minDays) {
        return `${minDays} ${minDays === 1 ? 'dia útil' : 'dias úteis'}`;
    }
    return `${minDays} a ${maxDays} dias úteis`;
}

/** ['P', 'M', 'G'] → "P, M e G". */
export function joinList(items) {
    if (items.length < 2) return items.join('');
    return `${items.slice(0, -1).join(', ')} e ${items.at(-1)}`;
}

export function formatZip(value = '') {
    const digits = String(value).replace(/\D/g, '').slice(0, 8);
    return digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
}
