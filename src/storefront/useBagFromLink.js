import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { matchBagLink, readBagLink } from './bagLink.js';
import { friendlyCartError, useStoreCart } from './StoreCartContext.jsx';

/**
 * Puts the pieces of a link (bagLink.js) in the bag.
 *
 * The address keeps the list until they are in, so a reload or "Tentar de
 * novo" finishes the job; then the open bag takes its place in the address.
 * Doing it twice doubles nothing: each piece ends up with at least what the
 * link asks for.
 *
 * @param catalog what `useStoreProducts` returned: the link only names variants
 * @returns {{filling: boolean, failure: string, retry: () => void}}
 */
export function useBagFromLink(catalog) {
    const { addFromLink } = useStoreCart();
    const [params] = useSearchParams();
    const list = params.get('sacola');
    const asked = useMemo(() => readBagLink(list), [list]);
    const [failed, setFailed] = useState(null); // { asked, message }
    const sentRef = useRef(null);
    const { status, code, data: products, retry: reloadCatalog } = catalog;

    useEffect(() => {
        if (!asked || status !== 'ready' || sentRef.current === asked) return;
        sentRef.current = asked;
        addFromLink(matchBagLink(asked, products)).then((result) => {
            if (result.status === 'failed') setFailed({ asked, message: result.message });
        });
    }, [addFromLink, asked, failed, products, status]);

    const retry = useCallback(() => {
        sentRef.current = null;
        setFailed(null);
        if (status === 'error') reloadCatalog();
    }, [reloadCatalog, status]);

    let failure = '';
    if (asked && status === 'error') failure = friendlyCartError({ code });
    else if (asked && failed?.asked === asked) failure = failed.message;
    return { filling: Boolean(asked) && !failure, failure, retry };
}
