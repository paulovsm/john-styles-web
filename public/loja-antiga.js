/*
 * Takes visitors of the old store (the Nuvemshop showcase) to the new one.
 *
 * This site never runs it: the old store loads it, through a tag in its panel.
 * How to turn it on and off: docs/loja-antiga-no-google.md.
 *
 * Only the showcase moves. Checkout, bag, account and policies exist only over
 * there, and the new store itself pays at loja.fleekauthority.com/checkout: an
 * address that is not listed here stays where it is.
 */
(function () {
    const OLD_STORE = ['loja.fleekauthority.com', 'fleekauthority.lojavirtualnuvem.com.br'];
    const NEW_STORE = 'https://fleekauthority.com/loja';
    const LISTS = [
        'produtos',
        'search',
        'camiseta-para-trabalhar',
        'camisa-polo-para-trabalhar',
        'entrevista-de-emprego',
        'roupas-para-entrevistas-de-trabalho-formal-corporativo',
        'roupas-para-entrevistas-de-trabalho-profissional-moderno',
        'roupas-para-entrevistas-de-trabalho-ambiente-criativo',
        'primeiro-dia',
    ];

    // In a frame, it is the Nuvemshop panel previewing the old store.
    if (!OLD_STORE.includes(location.hostname) || window.top !== window.self) return;

    const parts = location.pathname.split('/').filter(Boolean);
    const piece = parts.length === 2 && parts[0] === 'produtos' ? parts[1] : '';
    if (!piece && !parts.every((part) => LISTS.includes(part))) return;

    // The chosen color and size keep their id under another name; campaign parameters go along.
    const query = location.search.replace(/([?&])variant=/, '$1variante=');
    location.replace(NEW_STORE + (piece ? `/${piece}` : '') + query);
}());
