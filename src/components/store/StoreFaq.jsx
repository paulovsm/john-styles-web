import React from 'react';
import { STORE_FAQ } from '../../storefront/config';

/** Native <details>: keyboard and screen-reader support without extra script. */
export default function StoreFaq({ ids }) {
    const items = ids ? STORE_FAQ.filter((item) => ids.includes(item.id)) : STORE_FAQ;
    return (
        <div className="st-faq">
            {items.map((item) => (
                <details key={item.id} className="st-faq__item">
                    <summary>{item.question}</summary>
                    <p>{item.answer}</p>
                </details>
            ))}
        </div>
    );
}
