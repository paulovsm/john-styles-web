import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { defaultColor, imageForColor, imageSources, purchasableColors } from '../src/storefront/catalog.js';
import {
    DISCOUNT_COPY,
    DISCOUNT_TIERS,
    FABRIC_GUIDE,
    PRODUCT_FAQ_IDS,
    STORE_CONTACT_EMAIL,
    STORE_FAQ,
    STORE_HOME_HEADING,
    STORE_HOME_LEAD,
    STORE_LEGAL,
    STORE_NAME,
    STORE_PATH,
    TRUST_POINTS,
    displayName,
    photoAlt,
    productKind,
    productUse,
} from '../src/storefront/config.js';
import { discountedPrice, tierPercent, tierPieces } from '../src/storefront/discount.js';
import { formatPrice, formatPriceRange } from '../src/storefront/format.js';
import { choicePath, productPath } from '../src/storefront/links.js';
import { SERVER_TEXT_ID } from '../src/storefront/serverText.js';

/**
 * The store pages as plain text and links, for readers that do not run
 * JavaScript: AI assistants, simple crawlers, an old browser. Same facts and
 * same words as the screen (both read src/storefront/config.js and the same
 * catalog), so there is no separate version for machines.
 *
 * It sits next to the app's root, never inside it. In a browser that runs
 * JavaScript it stays hidden and the store removes it on its first paint
 * (StoreLayout.jsx). If the store has not painted after a few seconds, the text
 * shows up: a slow or blocked script leaves something to read, not a blank page.
 */

const WAITING_CLASS = 'store-starting';
const REVEAL_AFTER_MS = 5_000;

const STYLE = `
.${WAITING_CLASS} #${SERVER_TEXT_ID}{display:none}
#${SERVER_TEXT_ID}{box-sizing:border-box;max-width:780px;margin:0 auto;padding:20px 16px 64px;color:#1a211e;font:16px/1.6 Inter,system-ui,sans-serif}
#${SERVER_TEXT_ID} h1,#${SERVER_TEXT_ID} h2,#${SERVER_TEXT_ID} h3{font-family:Montserrat,system-ui,sans-serif;font-weight:700;line-height:1.15;letter-spacing:-.02em}
#${SERVER_TEXT_ID} h1{margin:32px 0 12px;font-size:34px}
#${SERVER_TEXT_ID} h2{margin:48px 0 12px;font-size:24px}
#${SERVER_TEXT_ID} h3{margin:24px 0 4px;font-size:18px}
#${SERVER_TEXT_ID} p,#${SERVER_TEXT_ID} dl{margin:0 0 12px}
#${SERVER_TEXT_ID} ul{margin:0 0 12px;padding:0 0 0 20px;list-style:disc}
#${SERVER_TEXT_ID} dt{float:left;margin-right:8px;color:#606562}
#${SERVER_TEXT_ID} dd{margin:0}
#${SERVER_TEXT_ID} a{color:inherit;text-decoration:underline;text-underline-offset:3px}
#${SERVER_TEXT_ID} img{display:block;width:240px;max-width:100%;height:auto;margin:12px 0;border-radius:8px;background:#eef1f0}
`.trim();

const SCRIPT = `(function(c){c.add('${WAITING_CLASS}');setTimeout(function(){c.remove('${WAITING_CLASS}')},${REVEAL_AFTER_MS})})(document.documentElement.classList)`;

/** Goes in the page's <head>, before the body is read. */
export const STATIC_HEAD = `<style>${STYLE}</style>\n  <script>${SCRIPT}</script>`;

const h = React.createElement;
const list = (items, separator = ', ') => items.flatMap((item, index) => (index ? [separator, item] : [item]));

function page(...content) {
    return renderToStaticMarkup(h('div', { id: SERVER_TEXT_ID },
        h('p', null, h('a', { href: STORE_PATH }, `Loja ${STORE_NAME}`)),
        ...content,
        h('noscript', null, h('p', null, 'Para montar a sacola e pagar, ative o JavaScript do navegador.')),
        h('p', null,
            h('a', { href: `mailto:${STORE_CONTACT_EMAIL}` }, STORE_CONTACT_EMAIL),
            ' · ',
            h('a', { href: '/privacy' }, 'Privacidade'),
        ),
        h('p', null, `${STORE_LEGAL.name} · CNPJ ${STORE_LEGAL.cnpj} · ${STORE_LEGAL.address}`),
    ));
}

const variantName = (variant) => [variant.color, variant.size].filter(Boolean).join(' ');

/**
 * What can be bought right now, each color and size with the link that opens
 * it chosen. No quantities: this text is quoted long after it was read.
 */
function Stock({ product, soldOut = false }) {
    const colors = purchasableColors(product);
    const shown = colors.length
        ? product.variants.filter((variant) => colors.some((color) => color.name === variant.color))
        : product.variants;
    const inStock = shown.filter((variant) => variant.available);
    const gone = shown.filter((variant) => !variant.available);
    const samePrice = product.priceMin === product.priceMax;
    if (inStock.length === 0) return h('p', null, 'Esgotado em todas as cores e tamanhos.');
    return h(React.Fragment, null,
        h('p', null, 'Em estoque: ', ...list(inStock.map((variant) => h('a', { key: variant.id, href: choicePath(product, variant) },
            samePrice ? variantName(variant) : `${variantName(variant)} (${formatPrice(variant.price)})`))), '.'),
        soldOut && gone.length > 0 && h('p', null, `Esgotado: ${gone.map(variantName).join(', ')}.`),
    );
}

function Photo({ product }) {
    const photo = imageForColor(product, defaultColor(product));
    if (!photo) return null;
    return h('img', {
        src: imageSources(photo.src, photo.width).src,
        width: photo.width || undefined,
        height: photo.height || undefined,
        alt: photoAlt(product, photo),
        loading: 'lazy',
    });
}

/** Price of the piece, alone and in each tier of the progressive discount. */
const Prices = ({ product }) => product.available && h(React.Fragment, null,
    h('p', null, formatPriceRange(product.priceMin, product.priceMax)),
    h('ul', null, DISCOUNT_TIERS.map((tier) => h('li', { key: tier.minPieces },
        `${tierPieces(tier)} (${tierPercent(tier)}): ${formatPriceRange(discountedPrice(product.priceMin, tier), discountedPrice(product.priceMax, tier))}/peça`))),
);

const Discount = () => h(React.Fragment, null,
    h('h2', null, DISCOUNT_COPY.title),
    h('ul', null, DISCOUNT_TIERS.map((tier) => h('li', { key: tier.minPieces }, `${tierPercent(tier)} em ${tierPieces(tier)}`))),
    h('p', null, `${DISCOUNT_COPY.combine} ${DISCOUNT_COPY.where}`),
);

const Piece = ({ product }) => h('section', null,
    h('h3', null, h('a', { href: productPath(product) }, displayName(product))),
    productUse(product) && h('p', null, productUse(product)),
    h(Prices, { product }),
    h(Stock, { product }),
);

const Questions = ({ ids }) => STORE_FAQ
    .filter((item) => !ids || ids.includes(item.id))
    .map((item) => h(React.Fragment, { key: item.id }, h('h3', null, item.question), h('p', null, item.answer)));

export function storeHomeBody(products) {
    const byId = new Map(products.map((product) => [product.id, product]));
    const guide = FABRIC_GUIDE.filter((row) => byId.has(row.productId));
    return page(
        h('h1', null, STORE_HOME_HEADING),
        h('p', null, STORE_HOME_LEAD),
        h(Discount, null),
        h('h2', null, 'As peças'),
        products.length === 0 && h('p', null, 'Nenhuma peça publicada no momento.'),
        ...products.map((product) => h(Piece, { key: product.id, product })),
        h('ul', null, TRUST_POINTS.map((point) => h('li', { key: point.id }, `${point.title}: ${point.text}`))),
        guide.length > 0 && h('h2', null, 'Qual escolher'),
        guide.length > 0 && h('ul', null, guide.map((row) => {
            const product = byId.get(row.productId);
            return h('li', { key: row.situation }, `${row.situation}: `, h('a', { href: productPath(product) }, displayName(product)), `. ${row.reason}`);
        })),
        h('h2', null, 'Dúvidas'),
        h(Questions, null),
    );
}

export function storeProductBody(product, products = []) {
    const others = products.filter((entry) => entry.id !== product.id && entry.available);
    return page(
        h('h1', null, displayName(product)),
        h(Prices, { product }),
        productUse(product) && h('p', null, productUse(product)),
        h(Photo, { product }),
        product.available && h(Discount, null),
        h('h2', null, 'Cores e tamanhos'),
        h(Stock, { product, soldOut: true }),
        h('h2', null, 'Sobre a peça'),
        product.descriptionTitle && h('h3', null, product.descriptionTitle),
        ...product.description.map((paragraph) => h('p', { key: paragraph }, paragraph)),
        h('dl', null,
            productKind(product) && h('div', null, h('dt', null, 'Tipo'), h('dd', null, productKind(product))),
            product.composition && h('div', null, h('dt', null, 'Composição'), h('dd', null, product.composition)),
        ),
        h('h2', null, 'Antes de comprar'),
        h(Questions, { ids: PRODUCT_FAQ_IDS }),
        others.length > 0 && h('h2', null, 'Complete a semana'),
        ...others.map((entry) => h(Piece, { key: entry.id, product: entry })),
    );
}

/** The catalog did not answer: no price, no stock, and the reason. */
export function storeUnavailableBody() {
    return page(
        h('h1', null, 'Loja indisponível'),
        h('p', null, 'Não conseguimos carregar as peças agora. A loja está temporariamente fora do ar. Preços e estoque só aparecem quando confirmados pela loja.'),
        h('h2', null, 'Dúvidas'),
        h(Questions, null),
    );
}

export function storeMissingBody() {
    return page(
        h('h1', null, 'Peça não encontrada'),
        h('p', null, 'Ela pode ter saído da loja. ', h('a', { href: STORE_PATH }, 'Ver as peças')),
    );
}
