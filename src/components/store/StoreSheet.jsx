import React, { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Close } from '@mui/icons-material';

const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Store dialog: a bottom sheet on phones, a side panel from 768 px. Focus is
 * moved in, trapped, and returned to the trigger; Escape and the backdrop
 * close it (nothing here can lose user data). Rendered inside `.store` so the
 * store tokens apply in the portal too.
 */
export default function StoreSheet({ isOpen, onClose, title, description, children, footer, variant = 'side' }) {
    const panelRef = useRef(null);
    const titleId = useId();
    const descriptionId = useId();
    const onCloseRef = useRef(onClose);
    useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

    useEffect(() => {
        if (!isOpen) return undefined;
        const previouslyFocused = document.activeElement;
        const panel = panelRef.current;
        const focusables = () => Array.from(panel?.querySelectorAll(FOCUSABLE) || []);

        const onKeyDown = (event) => {
            if (event.key === 'Escape') {
                event.stopPropagation();
                onCloseRef.current();
                return;
            }
            if (event.key !== 'Tab') return;
            const items = focusables();
            if (items.length === 0) {
                event.preventDefault();
                return;
            }
            const first = items[0];
            const last = items[items.length - 1];
            if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        };

        document.addEventListener('keydown', onKeyDown);
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        panel?.focus();

        return () => {
            document.removeEventListener('keydown', onKeyDown);
            document.body.style.overflow = previousOverflow;
            if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
        };
    }, [isOpen]);

    if (!isOpen) return null;

    return createPortal(
        <div className={`store st-sheet-root st-sheet-root--${variant}`}>
            <div className="st-sheet-backdrop" aria-hidden="true" onClick={onClose} />
            <div
                ref={panelRef}
                className="st-sheet"
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                aria-describedby={description ? descriptionId : undefined}
                tabIndex={-1}
            >
                <div className="st-sheet__head">
                    <h2 id={titleId} className="st-sheet__title">{title}</h2>
                    <button type="button" className="st-icon-btn" onClick={onClose} aria-label="Fechar">
                        <Close aria-hidden="true" />
                    </button>
                </div>
                {description && <p id={descriptionId} className="st-sheet__description">{description}</p>}
                <div className="st-sheet__body">{children}</div>
                {footer && <div className="st-sheet__foot">{footer}</div>}
            </div>
        </div>,
        document.body,
    );
}
