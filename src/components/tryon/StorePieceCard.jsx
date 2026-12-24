import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Card from '../common/Card';
import Button from '../common/Button';
import Loading from '../common/Loading';

const linkStyles = 'inline-flex min-h-11 items-center text-sm font-semibold text-brand-navy underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-navy';

/**
 * The piece of a try-on opened from the store. It arrives chosen, so there is
 * nothing to select here: only what it is, and the way back to change it.
 *
 * @param {{status: string, code?: string, retry: () => void}} state answer of the store (see useCatalog.js)
 * @param {object|null} piece from `tryOnPiece`; null while loading, or when the store no longer has it
 */
export default function StorePieceCard({ state, piece }) {
    const { t } = useTranslation();
    const gone = state.status === 'ready' || state.code === 'NOT_FOUND';

    return (
        <Card>
            <Card.Body>
                <Card.Title as="h2" className="mb-4">{t('tryOn.store.piece')}</Card.Title>
                {piece ? (
                    <div className="flex items-center gap-4">
                        {/* The photo is cut out: its frame stays light in the dark theme, or a black shirt would vanish. */}
                        <div className="theme-light shrink-0 overflow-hidden rounded-md border border-grey-light bg-white-sunken">
                            <img src={piece.thumb} alt="" width="80" height="102" className="block h-[102px] w-20 object-contain" />
                        </div>
                        <div className="min-w-0">
                            <p className="font-semibold text-brand-navy">{piece.title}</p>
                            <p className="text-sm text-grey-medium">{[piece.color, piece.size].filter(Boolean).join(' · ')}</p>
                            <Link to={piece.path} className={linkStyles}>{t('tryOn.store.change')}</Link>
                        </div>
                    </div>
                ) : state.status === 'loading' ? (
                    <p role="status" className="flex items-center gap-3 text-sm text-grey-medium">
                        <Loading type="spinner" size={20} />
                        {t('tryOn.store.loading')}
                    </p>
                ) : gone ? (
                    <div role="alert">
                        <p className="text-sm text-grey-dark">{t('tryOn.store.unavailable')}</p>
                        <Link to="/loja" className={linkStyles}>{t('tryOn.store.seeStore')}</Link>
                    </div>
                ) : (
                    <div role="alert">
                        <p className="mb-3 text-sm text-grey-dark">{t('tryOn.store.error')}</p>
                        <Button variant="outline" onClick={state.retry}>{t('tryOn.store.retry')}</Button>
                    </div>
                )}
            </Card.Body>
        </Card>
    );
}
