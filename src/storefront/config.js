/**
 * Editorial configuration of the store. Commercial data (price, stock, images,
 * variants) never lives here: it always comes from the Storefront API. This
 * file holds what the Fleek team writes or decides, including the two facts
 * the API gets wrong or leaves out today (composition and photo colors).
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

/**
 * Who sells: the company behind the store, as approved on 24/12/2026 for the
 * store's footer. The law asks for the name, the CNPJ and the address on any
 * site that sells (Decreto 7.962/2013, art. 2), so they close every store page.
 */
export const STORE_LEGAL = Object.freeze({
    name: 'GLPV COMERCIO DE VESTUARIO LTDA',
    cnpj: '58.580.091/0001-61',
    address: 'Av. Paulista, 726, conj. 1202, Bela Vista, São Paulo/SP, CEP 01310-910',
});

/** Known products, in showcase order. Products published later still appear, after these. */
export const PRODUCT_IDS = Object.freeze({
    egyptian: 212447909,
    modal: 234304597,
    polo: 234301903,
});

export const SHOWCASE_ORDER = [PRODUCT_IDS.egyptian, PRODUCT_IDS.modal, PRODUCT_IDS.polo];

/** The two T-shirts people hesitate between; "Qual escolher" on the store home compares them. */
export const TSHIRT_IDS = [PRODUCT_IDS.egyptian, PRODUCT_IDS.modal];

/**
 * Composition: the partners decided on 23/12/2026 that the supplier's figures
 * (Sua Fábrica) prevail over the ones in the Nuvemshop panel. The physical
 * label has yet to confirm them. `outdated` holds the percentages the panel
 * stated on that day: if it ever states others, someone corrected it on
 * purpose, and the panel is right again. The modal needs no entry, because
 * the panel and the supplier agree (91/9).
 */
export const COMPOSITION_DECISIONS = Object.freeze({
    [PRODUCT_IDS.egyptian]: { outdated: '100', shown: '93% algodão egípcio, 7% elastano' },
    [PRODUCT_IDS.polo]: { outdated: '97/3', shown: '95% algodão Pima, 5% elastano' },
});

/**
 * What each photo shows, checked by eye. Nuvemshop ties one photo to each
 * color, through the variant's `image_id`: the front ones have been tied in the
 * panel since 24/12/2026. The back ones cannot be, and the API never says which
 * side a photo shows. A tie made in the panel wins over this map; a photo in
 * neither is treated as having no color.
 */
export const PHOTO_VIEWS = Object.freeze({
    1350900973: { color: 'Preto', view: 'frente' },        // egípcio
    1350901010: { color: 'Azul Marinho', view: 'frente' },
    1350901032: { color: 'Preto', view: 'frente' },        // tech modal
    1350901068: { color: 'Preto', view: 'costas' },
    1350901091: { color: 'Azul Marinho', view: 'frente' },
    1350901122: { color: 'Azul Marinho', view: 'costas' },
    1350901173: { color: 'Preto', view: 'frente' },        // polo
    1350901224: { color: 'Preto', view: 'costas' },
    1350901277: { color: 'Azul Marinho', view: 'frente' },
    1350901329: { color: 'Azul Marinho', view: 'costas' },
});

/** Opening of the store home, on screen and in the text the server writes for readers without JavaScript. */
export const STORE_HOME_HEADING = 'Básicos que resolvem a semana de trabalho';
export const STORE_HOME_LEAD = 'Camisetas e polo masculinas para o escritório, a reunião e o caminho entre os dois. Escolha a peça, acerte o tamanho e monte a semana.';

/**
 * What the team writes about each product: a short display name, one line of
 * use, what the piece is in plain words, and the title search engines show
 * (people search for "camiseta algodão egípcio masculina", not for the short
 * name). A product without an entry falls back to the API name and shows no
 * "use" or "type" line.
 *
 * `about` is the text of "Sobre a peça", word for word as Guilherme approved it
 * on 24/12/2026. It takes the place of the description in the Nuvemshop panel.
 * The percentages stay out of it: "Composição" has a line of its own.
 */
export const PRODUCT_EDITORIAL = Object.freeze({
    [PRODUCT_IDS.egyptian]: {
        displayName: 'Camiseta Algodão Egípcio',
        shortLabel: 'Algodão Egípcio',
        kind: 'Camiseta masculina para trabalho',
        searchTitle: 'Camiseta Algodão Egípcio Masculina',
        use: 'Caimento estruturado e toque suave: a camiseta que segura uma reunião importante.',
        about: {
            title: 'Quando uma camiseta é o suficiente.',
            paragraphs: [
                'Estar bem-vestido não significa estar formal. Com caimento estruturado e aparência sofisticada, a Camiseta Algodão Egípcio traz a elegância de uma camisa com a naturalidade de uma camiseta.',
                'O algodão egípcio de fibra longa se destaca pela maciez, pelo toque refinado e pela durabilidade, com um toque de elastano para maior flexibilidade.',
                'Use com uma calça de alfaiataria para trabalhar ou com jeans e blazer para um jantar. Uma camiseta que mantém o visual alinhado sem exigir esforço.',
            ],
        },
    },
    [PRODUCT_IDS.modal]: {
        displayName: 'Camiseta Tech Modal',
        shortLabel: 'Tech Modal',
        kind: 'Camiseta masculina para trabalho',
        searchTitle: 'Camiseta Tech Modal Masculina para Trabalho',
        use: 'Leve e respirável: atravessa deslocamento, agenda cheia e fim de dia.',
        about: {
            title: 'O conforto que faz querer repetir.',
            paragraphs: [
                'A diferença começa no momento em que você veste. Leve, respirável e com toque sedoso, a Camiseta Tech Modal torna o conforto de uma peça básica em algo que você não vai querer abrir mão.',
                'O modal proporciona uma sensação de frescor e suavidade em contato com a pele, com um toque de elastano para maior flexibilidade.',
                'Combine com uma calça chino para trabalhar ou com jeans para viajar e aproveitar o fim de semana. Uma camiseta para escolher de novo, todos os dias.',
            ],
        },
    },
    [PRODUCT_IDS.polo]: {
        displayName: 'Polo Piquet Pima Lisa',
        shortLabel: 'Polo Pima',
        kind: 'Polo masculina para trabalho',
        searchTitle: 'Polo Masculina de Algodão Pima Piquet',
        use: 'A gola que sobe um degrau de formalidade sem chegar à camisa.',
        about: {
            title: 'Elegante sem estar formal.',
            paragraphs: [
                'Para os momentos em que uma camiseta é casual demais e uma camisa, formal demais. A Polo Piquet Pima combina a elegância da gola com a textura sofisticada do piquet, criando um visual naturalmente alinhado.',
                'O algodão Pima se destaca pela maciez, pelo conforto e pela durabilidade, com um toque de elastano para maior flexibilidade.',
                'Use com uma calça de alfaiataria para trabalhar ou com uma chino para um almoço ou jantar. Uma escolha atemporal para quem gosta de estar bem-vestido sem complicação.',
            ],
        },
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

export function productKind(product) {
    return PRODUCT_EDITORIAL[product?.id]?.kind || '';
}

/** "Camiseta Tech Modal em preto, costas". Names the color only when it is known. */
export function photoAlt(product, image) {
    if (image?.alt) return image.alt;
    const color = image?.color ? ` em ${image.color.toLowerCase()}` : '';
    return `${displayName(product)}${color}${image?.view ? `, ${image.view}` : ''}`;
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
 * All three fabrics have elastane, so it never sets one piece apart here, and
 * composition figures stay on the product page.
 */
export const FABRIC_GUIDE = Object.freeze([
    {
        situation: 'Dia quente, deslocamento, agenda corrida',
        productId: PRODUCT_IDS.modal,
        reason: 'O modal é leve e respira, e a malha acompanha o movimento sem perder o caimento.',
    },
    {
        situation: 'Reunião com cliente ou apresentação',
        productId: PRODUCT_IDS.egyptian,
        reason: 'Veste com mais estrutura e dá presença sem pedir camisa.',
    },
    {
        situation: 'Por baixo do blazer',
        productId: PRODUCT_IDS.egyptian,
        reason: 'Lisa e de gola redonda, fica limpa sob a lapela e mantém a linha.',
    },
    {
        situation: 'Precisa de um degrau a mais de formalidade',
        productId: PRODUCT_IDS.polo,
        reason: 'A gola e a textura do piquet Pima resolvem quando a camiseta parece casual demais.',
    },
]);

/**
 * Progressive discount, over the pieces of the whole bag, whatever they are.
 * Nuvemshop is the one that applies it: these are the rules of the promotion
 * set up in its panel, which the Storefront API does not publish. Changing or
 * ending the promotion there means changing this list too. The math and the
 * wording that depends on a number of pieces are in discount.js.
 */
export const DISCOUNT_TIERS = Object.freeze([
    { minPieces: 3, percent: 16 },
    { minPieces: 5, percent: 20 },
]);

export const DISCOUNT_COPY = Object.freeze({
    title: 'Leve mais peças e pague menos em cada uma',
    combine: 'Combine peças de toda a loja: camisetas e polo contam juntas.',
    where: 'O desconto entra na sacola e no checkout da Nuvemshop quando você chega à quantidade.',
});

/** Short trust strip under the showcase; details live in the FAQ. */
export const TRUST_POINTS = Object.freeze([
    { id: 'exchange', title: 'Devolução em 7 dias', text: 'Não serviu? Você tem 7 dias depois de receber para devolver a peça.' },
    { id: 'payment', title: 'Pix, cartão ou boleto', text: 'Pagamento no checkout seguro da Nuvemshop.' },
    { id: 'shipping', title: 'Frete pelo CEP', text: 'Calcule prazo e valor na página de cada peça.' },
]);

/** Questions repeated on every product page, before buying. */
export const PRODUCT_FAQ_IDS = Object.freeze(['troca', 'prazo', 'cuidados']);

/**
 * FAQ. Statements here are policy and stay provisional until the Fleek team
 * signs each one off (docs/loja-headless-prototipo.md). The law gives seven
 * days to give up a purchase made online (CDC, art. 49); an exchange is a
 * courtesy that depends on stock, so the two are never described as one.
 */
export const STORE_FAQ = Object.freeze([
    {
        id: 'troca',
        question: 'Posso devolver ou trocar?',
        answer: `Você tem 7 dias corridos depois de receber para devolver a peça e ter o dinheiro de volta, sem explicar o motivo, como prevê o Código de Defesa do Consumidor. Escreva para ${STORE_CONTACT_EMAIL} com o número do pedido. Se preferir trocar o tamanho ou a cor, escreva para o mesmo e-mail: a troca depende do estoque.`,
    },
    {
        id: 'pagamento',
        question: 'Quais formas de pagamento são aceitas?',
        answer: 'Pix, cartão de crédito e boleto, no checkout da Nuvemshop. As condições de parcelamento aparecem no próprio checkout, antes de você confirmar.',
    },
    {
        id: 'prazo',
        question: 'Qual o prazo de entrega?',
        answer: 'Depende do CEP e da modalidade. Use “Calcular frete e prazo” na página da peça para ver as opções reais antes de comprar.',
    },
    {
        id: 'tamanho',
        question: 'Como escolho o tamanho?',
        answer: 'Na página de cada peça, “Qual meu tamanho?” sugere um tamanho a partir da sua altura e do seu peso. Entre dois tamanhos, prefira o maior se gosta de folga e o menor se gosta de caimento justo.',
    },
    {
        id: 'cuidados',
        question: 'Como lavar para durar?',
        answer: 'Siga a etiqueta da peça. Em geral, lave do avesso, em água fria e sem alvejante, e seque à sombra. Evite a secadora: o calor desgasta o elastano da malha.',
    },
    {
        id: 'assistente',
        question: 'Posso comprar com a ajuda de um assistente de IA?',
        // The format is the one bagLink.js reads.
        answer: 'Pode. Preço, estoque e frete aparecem sem login, e cada cor e tamanho tem um link próprio, que abre a peça já escolhida. Para mandar a sacola pronta, o assistente monta um link como /loja?sacola=123-2,456-1: duas unidades da opção 123 e uma da 456. O número de cada opção é o que vem depois de “variante=” no link dela. Você confere a sacola e paga no checkout da Nuvemshop.',
    },
    {
        id: 'contato',
        question: 'Como falo com a Fleek?',
        answer: `Pelo e-mail ${STORE_CONTACT_EMAIL}, com o número do pedido quando já tiver comprado.`,
    },
]);

/** Cost-per-use premise shown on the product page. */
export const COST_PER_USE_PREMISE = Object.freeze({ usesPerWeek: 1, weeks: 52 });
