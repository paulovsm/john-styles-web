/**
 * The store piece a person wants to see on themselves, carried in the address:
 * `/try-on?loja=<handle>&cor=<color>&tamanho=<size>`.
 *
 * The same three parameters follow the person through login, e-mail
 * confirmation and onboarding. That way the piece survives a reload, the
 * redirect sign-in of in-app browsers and a confirmation link opened in
 * another tab, and the address can only ever lead back to the try-on.
 *
 * No imports: the route guard and the auth context are part of the app's
 * first load, and the store's catalog is not.
 */

function withPiece(path, { handle, color, size }) {
    const params = new URLSearchParams({ loja: handle });
    if (color) params.set('cor', color);
    if (size) params.set('tamanho', size);
    return `${path}?${params}`;
}

/** The try-on with a store piece already chosen. */
export function tryOnPath(piece) {
    return withPiece('/try-on', piece);
}

/** The piece named by an address; null when it did not come from the store. */
export function readTryOnLink(search) {
    const params = new URLSearchParams(search);
    const handle = params.get('loja');
    return handle ? { handle, color: params.get('cor'), size: params.get('tamanho') } : null;
}

/** `path` carrying on the piece of the current address, or just `path`. */
export function keepTryOn(path, search) {
    const piece = readTryOnLink(search);
    return piece ? withPiece(path, piece) : path;
}

/** Where signing in ends: back at the piece, else at the dashboard. */
export function afterSignIn(search) {
    const piece = readTryOnLink(search);
    return piece ? tryOnPath(piece) : '/dashboard';
}

/** Back to the store without signing in. */
export function storePagePath({ handle, color }) {
    return `/loja/${encodeURIComponent(handle)}${color ? `?${new URLSearchParams({ cor: color })}` : ''}`;
}
