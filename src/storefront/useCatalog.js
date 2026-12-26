import { useCallback, useEffect, useMemo, useState } from 'react';
import { clearCatalogCache, fetchProduct, fetchProducts, primeProduct } from './storeApi.js';

/**
 * Catalog hooks. State is one of:
 *   { status: 'loading' } | { status: 'ready', data, stale } | { status: 'error', code }
 * There is no "fallback" state: without an API answer the UI shows an error.
 */

function useRemote(load, key) {
    const [state, setState] = useState({ status: 'loading', key });
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        if (!load) return undefined;
        let active = true;
        load()
            .then((data) => {
                if (active) setState({ status: 'ready', data, key });
            })
            .catch((error) => {
                if (active) setState({ status: 'error', code: error?.code || 'STORE_UNAVAILABLE', key });
            });
        return () => { active = false; };
    }, [load, key, attempt]);

    const retry = useCallback(() => {
        clearCatalogCache();
        setState({ status: 'loading', key });
        setAttempt((value) => value + 1);
    }, [key]);

    // A stale state from a previous key (navigating between products) reads as loading.
    return state.key === key ? { ...state, retry } : { status: 'loading', retry };
}

export function useStoreProducts() {
    const load = useCallback(async () => {
        const products = await fetchProducts();
        products.forEach(primeProduct);
        return products;
    }, []);
    return useRemote(load, 'products');
}

/** Without a handle nothing is requested. */
export function useStoreProduct(handle) {
    const load = useMemo(() => (handle ? () => fetchProduct(handle) : null), [handle]);
    return useRemote(load, `product:${handle}`);
}
