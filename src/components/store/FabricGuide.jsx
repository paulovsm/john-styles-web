import React from 'react';
import { Link } from 'react-router-dom';
import { FABRIC_GUIDE, displayName } from '../../storefront/config';
import { productPath } from '../../storefront/seo';

/**
 * "Qual escolher": decision by situation, not a spec sheet. Rows whose product
 * is missing from the catalog are dropped; composition comes from the API.
 */
export default function FabricGuide({ products }) {
    const byId = new Map(products.map((product) => [product.id, product]));
    const rows = FABRIC_GUIDE.filter((row) => byId.has(row.productId));
    if (rows.length === 0) return null;
    const featured = [...new Set(rows.map((row) => row.productId))].map((id) => byId.get(id));

    return (
        <>
            <ul className="st-guide">
                {rows.map((row) => {
                    const product = byId.get(row.productId);
                    return (
                        <li key={row.situation} className="st-guide__row">
                            <p className="st-guide__situation">{row.situation}</p>
                            <p className="st-guide__pick">
                                <Link to={productPath(product)}>{displayName(product)}</Link>
                            </p>
                            <p className="st-guide__reason">{row.reason}</p>
                        </li>
                    );
                })}
            </ul>
            {featured.some((product) => product.composition) && (
                <dl className="st-composition">
                    {featured.filter((product) => product.composition).map((product) => (
                        <div key={product.id}>
                            <dt>{displayName(product)}</dt>
                            <dd>{product.composition}</dd>
                        </div>
                    ))}
                </dl>
            )}
        </>
    );
}
