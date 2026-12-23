import React from 'react';
import { Link } from 'react-router-dom';
import { imageForColor, imageSources, purchasableColors } from '../../storefront/catalog';
import { displayName, productUse } from '../../storefront/config';
import { formatPriceRange } from '../../storefront/format';
import { productPath } from '../../storefront/seo';

/**
 * Showcase card. The whole card is one link (the title carries the accessible
 * name), the photo is the API image in a uniform 11:14 frame, and the stock
 * line only says what the API says.
 */
export default function ProductCard({ product, headingLevel = 3, eager = false, compact = false, sizes = '(min-width: 768px) 30vw, 92vw' }) {
    const colors = purchasableColors(product);
    const image = imageForColor(product, colors[0]?.name);
    const sources = image ? imageSources(image.src, image.width) : null;
    const Heading = `h${headingLevel}`;
    const name = displayName(product);
    const use = productUse(product);

    return (
        <article className={`st-card${compact ? ' st-card--compact' : ''}${product.available ? '' : ' is-soldout'}`}>
            <Link to={productPath(product)} className="st-card__link">
                <div className="st-photo">
                    {sources ? (
                        <img
                            src={sources.src}
                            srcSet={sources.srcSet || undefined}
                            sizes={sizes}
                            width={image.width || 550}
                            height={image.height || 700}
                            alt={image.alt || `${name}${colors[0] ? ` na cor ${colors[0].name.toLowerCase()}` : ''}`}
                            loading={eager ? 'eager' : 'lazy'}
                            fetchPriority={eager ? 'high' : undefined}
                            decoding="async"
                        />
                    ) : (
                        <span className="st-photo__missing">Foto indisponível</span>
                    )}
                </div>
                <div className="st-card__body">
                    <Heading className="st-card__title">{name}</Heading>
                    {use && !compact && <p className="st-card__use">{use}</p>}
                    <p className="st-card__price">
                        {product.available ? formatPriceRange(product.priceMin, product.priceMax) : 'Esgotado'}
                    </p>
                    {colors.length > 0 && !compact && (
                        <p className="st-card__colors">
                            <span className="st-sr-only">Cores disponíveis: </span>
                            {colors.map((color) => (
                                <span key={color.name} className="st-chip">
                                    <span className="st-swatch" data-color={color.name} aria-hidden="true" />
                                    {color.name}
                                </span>
                            ))}
                        </p>
                    )}
                </div>
            </Link>
        </article>
    );
}
