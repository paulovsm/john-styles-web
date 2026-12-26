import React from 'react';
import { Link } from 'react-router-dom';
import { FABRIC_GUIDE, displayName } from '../../storefront/config';
import { productPath } from '../../storefront/links';

/**
 * "Qual escolher": decision by situation, not a spec sheet. Rows whose product
 * is missing from the catalog are dropped. Fabric composition is not shown
 * here: it lives only in the product page's detail section.
 */
export default function FabricGuide({ products }) {
    const byId = new Map(products.map((product) => [product.id, product]));
    const rows = FABRIC_GUIDE.filter((row) => byId.has(row.productId));
    if (rows.length === 0) return null;

    return (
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
    );
}
