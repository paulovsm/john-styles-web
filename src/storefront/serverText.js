import { useLayoutEffect } from 'react';

/** Where api/_storeBody.js writes the store page as text, for readers without JavaScript. */
export const SERVER_TEXT_ID = 'store-static';

/** A page of the store on screen takes the place of that text. */
export function useReplaceServerText() {
    useLayoutEffect(() => document.getElementById(SERVER_TEXT_ID)?.remove(), []);
}
