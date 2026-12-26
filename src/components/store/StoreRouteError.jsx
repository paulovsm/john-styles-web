import React, { useEffect, useState } from 'react';
import { useRouteError } from 'react-router-dom';
import Loading from '../common/Loading';
import { useReplaceServerText } from '../../storefront/serverText';

const RELOADED_AT = 'fleek.store.reloaded-at';
const RELOAD_PAUSE_MS = 60_000;
// How Chrome, Firefox, Safari and Vite word a file of the page that did not load.
const FILE_FAILURE = /dynamically imported module|importing a module|valid JavaScript MIME type|preload CSS/i;

/**
 * Whether reloading by itself is worth it: only for a missing file, only with a
 * connection (else the browser's own "no internet" page takes over) and never
 * twice in a row. Where the browser keeps no memory of the last time, it does
 * not try.
 */
function canReloadItself(error) {
    if (!FILE_FAILURE.test(error?.message) || navigator.onLine === false) return false;
    try {
        const last = Number(sessionStorage.getItem(RELOADED_AT));
        sessionStorage.setItem(RELOADED_AT, String(last)); // Throws when nothing can be kept.
        return Date.now() - last > RELOAD_PAUSE_MS;
    } catch {
        return false;
    }
}

const reloadPage = () => window.location.reload();

/**
 * Shown when a page of the store cannot open. Most often a file did not arrive
 * (weak signal) or no longer exists, because the store was updated while the
 * page was open. The bag is not lost: it lives in Nuvemshop.
 *
 * Part of the app's first load and drawn without Store.css, since the store's
 * files may be the missing ones.
 */
export default function StoreRouteError({ reload = reloadPage }) {
    const error = useRouteError();
    const [reloading] = useState(() => canReloadItself(error));
    useReplaceServerText();

    useEffect(() => {
        if (!reloading) return;
        sessionStorage.setItem(RELOADED_AT, String(Date.now()));
        reload();
    }, [reloading, reload]);

    return (
        <main id="main-content" tabIndex={-1} className="theme-light mx-auto min-h-[60vh] w-full max-w-[1312px] px-4 py-16 sm:px-6">
            {reloading ? <Loading size={40} className="w-full" /> : (
                <div className="grid max-w-[560px] justify-items-start gap-4">
                    <h1 className="font-display text-[32px] font-bold leading-[1.15] tracking-[-0.04em] text-grey-dark">
                        Não conseguimos abrir esta página
                    </h1>
                    <p className="text-grey-medium">
                        Pode ter sido a conexão ou uma atualização da loja. O que está na sua sacola continua lá.
                    </p>
                    <button
                        type="button"
                        onClick={reload}
                        className="min-h-[50px] rounded-[4px] bg-brand-navy px-5 text-[13px] font-bold uppercase tracking-[0.045em] text-white-pure"
                    >
                        Recarregar
                    </button>
                </div>
            )}
        </main>
    );
}
