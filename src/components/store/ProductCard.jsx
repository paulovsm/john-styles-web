import React from 'react';
import { Link } from 'react-router-dom';
import TierPrices from './TierPrices';
import { availableSizes, defaultColor, imageForColor, imageSources, purchasableColors } from '../../storefront/catalog';
import { displayName, photoAlt, productUse } from '../../storefront/config';
import { formatPriceRange } from '../../storefront/format';
import { productPath } from '../../storefront/links';

/**
 * Showcase card. Only the title is a link, stretched over the whole card, so
 * its accessible name is the piece and nothing else. The photo is the one of
 * the color the product page opens in, in a uniform 11:14 frame, and the stock
 * lines only say what the API says.
 */
export default function ProductCard({ product, headingLevel = 3, eager = false, compact = false, sizes = '(min-width: 980px) 400px, (min-width: 640px) 46vw, 92vw' }) {
    const colors = purchasableColors(product);
    const image = imageForColor(product, defaultColor(product));
    const sources = image ? imageSources(image.src, image.width) : null;
    const Heading = `h${headingLevel}`;
    const use = productUse(product);

    return (
        <article className={`st-card${compact ? ' st-card--compact' : ''}${product.available ? '' : ' is-soldout'}`}>
            <div className="st-photo">
                {sources ? (
                    <img
                        src={sources.src}
                        srcSet={sources.srcSet || undefined}
                        sizes={sizes}
                        width={image.width || 1000}
                        height={image.height || 1500}
                        alt={photoAlt(product, image)}
                        loading={eager ? 'eager' : 'lazy'}
                        fetchPriority={eager ? 'high' : undefined}
                        decoding="async"
                    />
                ) : (
                    <span className="st-photo__missing">Foto indisponível</span>
                )}
            </div>
            <div className="st-card__body">
                <Heading className="st-card__title">
                    <Link to={productPath(product)} className="st-card__link">{displayName(product)}</Link>
                </Heading>
                {use && !compact && <p className="st-card__use">{use}</p>}
                <p className="st-card__price">
                    {product.available ? formatPriceRange(product.priceMin, product.priceMax) : 'Esgotado'}
                </p>
                {product.available && !compact && <TierPrices min={product.priceMin} max={product.priceMax} />}
                {colors.length > 0 && (
                    <ul className="st-card__stock" aria-label="Cores e tamanhos em estoque">
                        {colors.map((color) => {
                            const inStock = availableSizes(product, color.name);
                            return (
                                <li key={color.name}>
                                    <span className="st-swatch" data-color={color.name} aria-hidden="true" />
                                    <span>{color.name}{inStock.length > 0 && `: ${inStock.join(', ')}`}</span>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>
        </article>
    );
}
