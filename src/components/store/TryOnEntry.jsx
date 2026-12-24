import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { PhotoCameraOutlined } from '@mui/icons-material';
import StoreSheet from './StoreSheet';
import { useAuth } from '../../contexts/AuthContext';
import { imageForColor, imageSources } from '../../storefront/catalog';
import { displayName } from '../../storefront/config';
import { tryOnPath } from '../../storefront/tryOnLink';

function EntryText() {
    return (
        <>
            <PhotoCameraOutlined aria-hidden="true" />
            <span>
                <strong>Veja em você</strong>
                <span>Prove esta peça numa foto sua, com o John Styles.</span>
            </span>
        </>
    );
}

/**
 * "Veja em você": opens the John Styles try-on with this piece, color and
 * size already chosen. The try-on needs an account (generating an image has a
 * per-person quota), so a visitor who is not signed in is told before leaving
 * the store, and comes back to the same piece after signing in. Whoever is
 * signed in goes straight there.
 */
export default function TryOnEntry({ product, color, size }) {
    const [open, setOpen] = useState(false);
    // The store never waits for the session, so until it is known this is the visitor's version.
    const signedIn = Boolean(useAuth()?.currentUser);
    const path = tryOnPath({ handle: product.handle, color, size });

    if (signedIn) {
        return <Link className="st-tryon" to={path}><EntryText /></Link>;
    }

    const photo = imageForColor(product, color);
    return (
        <>
            <button type="button" className="st-tryon" onClick={() => setOpen(true)} aria-haspopup="dialog">
                <EntryText />
            </button>
            <StoreSheet isOpen={open} onClose={() => setOpen(false)} title="Veja em você" variant="center">
                <div className="st-tryon-piece">
                    {photo && (
                        <div className="st-cart-line__media">
                            <img src={imageSources(photo.src, photo.width).thumb} alt="" width="72" height="92" />
                        </div>
                    )}
                    <p>
                        <strong>{displayName(product)}</strong>
                        <span className="st-muted">{[color, size].filter(Boolean).join(' · ')}</span>
                    </p>
                </div>
                <p>
                    O provador do John Styles precisa de uma conta. Você entra (ou cria a sua) e volta direto para
                    esta peça.
                </p>
                <ol className="st-steps">
                    <li><strong>Entre na sua conta.</strong> Se for nova, antes há um cadastro rápido de estilo.</li>
                    <li><strong>Escolha uma foto sua</strong>, de corpo inteiro e de frente.</li>
                    <li><strong>Gere a imagem.</strong> A peça já vem selecionada.</li>
                </ol>
                <p className="st-muted">Para comprar, você não precisa dessa conta.</p>
                <div className="st-sheet__actions">
                    <Link className="st-btn st-btn--primary st-btn--block" to={path}>Entrar e provar</Link>
                    <button type="button" className="st-btn st-btn--outline st-btn--block" onClick={() => setOpen(false)}>
                        Continuar na loja
                    </button>
                </div>
            </StoreSheet>
        </>
    );
}
