import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { PhotoCameraOutlined } from '@mui/icons-material';
import StoreSheet from './StoreSheet';

/**
 * "Veja em você" — visual entry for the guest try-on.
 *
 * Prototype only: generation without an account does not exist (the try-on
 * endpoint requires a Firebase token and a per-user quota). The sheet explains
 * the intended flow and offers the path that works today. Nothing is uploaded
 * or generated from here.
 */
export default function TryOnEntry({ productName }) {
    const [open, setOpen] = useState(false);

    return (
        <>
            <button type="button" className="st-tryon" onClick={() => setOpen(true)} aria-haspopup="dialog">
                <PhotoCameraOutlined aria-hidden="true" />
                <span>
                    <strong>Veja em você</strong>
                    <span>Como a {productName.toLowerCase()} fica numa foto sua: o provador do John Styles.</span>
                </span>
            </button>
            <StoreSheet
                isOpen={open}
                onClose={() => setOpen(false)}
                title="Provador virtual"
                variant="center"
            >
                <ol className="st-steps">
                    <li><strong>Envie uma foto sua</strong> de corpo inteiro, de frente.</li>
                    <li><strong>O John Styles veste a peça</strong> em você, com inteligência artificial.</li>
                    <li><strong>Decida com a imagem</strong>: cor, combinação e caimento antes de comprar.</li>
                </ol>
                <p className="st-muted">
                    Provar a peça da loja aqui mesmo, sem conta, ainda não está disponível. Hoje o provador funciona
                    dentro do John Styles, com conta, usando as peças do seu guarda-roupa.
                </p>
                <div className="st-sheet__actions">
                    <Link className="st-btn st-btn--primary st-btn--block" to="/try-on">Provar no John Styles</Link>
                    <button type="button" className="st-btn st-btn--outline st-btn--block" onClick={() => setOpen(false)}>
                        Continuar na loja
                    </button>
                </div>
            </StoreSheet>
        </>
    );
}
