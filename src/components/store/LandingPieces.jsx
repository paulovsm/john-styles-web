import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { defaultColor, imageForColor, imageSources } from '../../storefront/catalog';
import { displayName, sortForShowcase } from '../../storefront/config';
import { formatPrice } from '../../storefront/format';
import { productPath } from '../../storefront/links';
import { useStoreProducts } from '../../storefront/useCatalog';

/**
 * The pieces on sale, in the store block of the landing page. Photo, name and
 * price are the store's answer. Without one, or with nothing in stock, no piece
 * is shown: the block around it keeps its text and its way into the store.
 */
export default function LandingPieces({ placeholder = null }) {
    const { t } = useTranslation();
    const state = useStoreProducts();
    if (state.status === 'loading') return placeholder;

    const pieces = state.status === 'ready'
        ? sortForShowcase(state.data).filter((product) => product.available).slice(0, 3)
        : [];
    if (pieces.length === 0) return null;

    return (
        <ul className="universal-pieces">
            {pieces.map((product) => {
                const image = imageForColor(product, defaultColor(product));
                const sources = image ? imageSources(image.src, image.width) : null;
                const price = formatPrice(product.priceMin);
                return (
                    <li key={product.id}>
                        <Link className="universal-piece" to={productPath(product)}>
                            <span className="universal-piece-photo">
                                {sources && (
                                    <img
                                        src={sources.src}
                                        srcSet={sources.srcSet || undefined}
                                        sizes="(min-width: 1280px) 400px, (min-width: 640px) 31vw, 96px"
                                        width={image.width || 1000}
                                        height={image.height || 1500}
                                        alt=""
                                        loading="lazy"
                                        decoding="async"
                                    />
                                )}
                            </span>
                            <div className="universal-piece-text">
                                <h3>{displayName(product)}</h3>
                                <span>{product.priceMax > product.priceMin ? t('experienceV2.store.from', { price }) : price}</span>
                            </div>
                        </Link>
                    </li>
                );
            })}
        </ul>
    );
}
