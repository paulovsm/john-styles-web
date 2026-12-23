/**
 * Editorial configuration of the store prototype. Commercial data (price,
 * stock, images, variants) never lives here: it always comes from the
 * Storefront API. This file only holds words the Fleek team writes.
 */

/**
 * Indexing switch. While false, every store page ships `noindex, nofollow`
 * (client meta and the server-rendered head) and the sitemap leaves the store
 * out. Flipping it is a launch decision, not a code change elsewhere.
 */
export const STORE_INDEXABLE = true;

export const STORE_PATH = '/loja';
export const STORE_CONTACT_EMAIL = 'contato@fleekauthority.com';
export const STORE_NAME = 'Fleek Authority';

/** Known products, in showcase order. Products published later still appear, after these. */
export const PRODUCT_IDS = Object.freeze({
    egyptian: 212447909,
    modal: 234304597,
    polo: 234301903,
});

export const SHOWCASE_ORDER = [PRODUCT_IDS.egyptian, PRODUCT_IDS.modal, PRODUCT_IDS.polo];

/**
 * Short display name and one line of use per product. A product without an
 * entry falls back to the API name and shows no "use" line.
 */
export const PRODUCT_EDITORIAL = Object.freeze({
    [PRODUCT_IDS.egyptian]: {
        displayName: 'Camiseta Algodão Egípcio',
        shortLabel: 'Algodão Egípcio',
        use: 'Encorpada e estruturada: a camiseta que segura uma reunião importante.',
    },
    [PRODUCT_IDS.modal]: {
        displayName: 'Camiseta Tech Modal',
        shortLabel: 'Tech Modal',
        use: 'Leve, com elastano: atravessa deslocamento, ar-condicionado e fim de dia.',
    },
    [PRODUCT_IDS.polo]: {
        displayName: 'Polo Piquet Pima Lisa',
        shortLabel: 'Polo Pima',
        use: 'A gola que sobe um degrau de formalidade sem chegar à camisa.',
    },
});

export function displayName(product) {
    return PRODUCT_EDITORIAL[product?.id]?.displayName || product?.name || '';
}

/** Compact label for tight controls (week builder select). */
export function shortLabel(product) {
    return PRODUCT_EDITORIAL[product?.id]?.shortLabel || displayName(product);
}

export function productUse(product) {
    return PRODUCT_EDITORIAL[product?.id]?.use || '';
}

/** Orders a product list: known products first (showcase order), new ones after. */
export function sortForShowcase(products = []) {
    const rank = (product) => {
        const index = SHOWCASE_ORDER.indexOf(product.id);
        return index >= 0 ? index : SHOWCASE_ORDER.length;
    };
    return [...products].sort((a, b) => rank(a) - rank(b));
}

/**
 * "Qual escolher": decision by situation. Each row points to one product.
 * Claims are generic properties of the fibres; composition figures are shown
 * from the API description, never typed here.
 */
export const FABRIC_GUIDE = Object.freeze([
    {
        situation: 'Dia quente, deslocamento, agenda corrida',
        productId: PRODUCT_IDS.modal,
        reason: 'Modal com elastano é leve, respira e acompanha o movimento sem perder o caimento.',
    },
    {
        situation: 'Reunião com cliente ou apresentação',
        productId: PRODUCT_IDS.egyptian,
        reason: 'Algodão de fibra longa dá toque macio e uma estrutura que não “desmancha” no corpo.',
    },
    {
        situation: 'Escritório com ar-condicionado, por baixo de blazer',
        productId: PRODUCT_IDS.egyptian,
        reason: 'Mais encorpada, mantém a linha sob outra peça e não marca.',
    },
    {
        situation: 'Precisa de um degrau a mais de formalidade',
        productId: PRODUCT_IDS.polo,
        reason: 'A gola e a textura do piquet Pima resolvem quando a camiseta parece casual demais.',
    },
]);

/** Short trust strip under the showcase; details live in the FAQ. */
export const TRUST_POINTS = Object.freeze([
    { id: 'exchange', title: 'Troca em 7 dias', text: 'Não serviu? Você tem 7 dias após receber para trocar ou devolver.' },
    { id: 'payment', title: 'Pix, cartão ou boleto', text: 'Pagamento no checkout seguro da Nuvemshop.' },
    { id: 'shipping', title: 'Frete pelo CEP', text: 'Calcule prazo e valor antes de finalizar.' },
]);

/**
 * FAQ. Statements here are policy, so every one of them needs the Fleek team's
 * sign-off before launch (flagged in docs/loja-headless-prototipo.md).
 */
export const STORE_FAQ = Object.freeze([
    {
        id: 'troca',
        question: 'Como funciona a troca?',
        answer: `Você tem 7 dias corridos após o recebimento para pedir troca ou devolução, como prevê o Código de Defesa do Consumidor. Escreva para ${STORE_CONTACT_EMAIL} com o número do pedido e combinamos o envio.`,
    },
    {
        id: 'pagamento',
        question: 'Quais formas de pagamento são aceitas?',
        answer: 'Pix, cartão de crédito e boleto, no checkout da Nuvemshop. As condições de parcelamento aparecem no próprio checkout, antes de você confirmar.',
    },
    {
        id: 'prazo',
        question: 'Qual o prazo de entrega?',
        answer: 'Depende do CEP e da modalidade. Use “Calcular frete” na página da peça para ver as opções reais antes de comprar.',
    },
    {
        id: 'tamanho',
        question: 'Como escolho o tamanho?',
        answer: 'Na página de cada peça, “Qual meu tamanho?” sugere um tamanho a partir da sua altura e do seu peso. Entre dois tamanhos, prefira o maior se gosta de folga e o menor se gosta de caimento justo.',
    },
    {
        id: 'cuidados',
        question: 'Como lavar para durar?',
        answer: 'Lave do avesso, em água fria, sem alvejante, e seque à sombra. Evite secadora: ela encurta a vida do elastano e do algodão de fibra longa.',
    },
    {
        id: 'contato',
        question: 'Como falo com a Fleek?',
        answer: `Pelo e-mail ${STORE_CONTACT_EMAIL}, com o número do pedido quando já tiver comprado.`,
    },
]);

/** Cost-per-use premise shown on the product page. */
export const COST_PER_USE_PREMISE = Object.freeze({ usesPerWeek: 1, weeks: 52 });
