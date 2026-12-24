import React, { useEffect, useRef, useState } from 'react';
import { imageSources } from '../../storefront/catalog';
import { photoAlt } from '../../storefront/config';

/**
 * Product gallery: only photos of the chosen color (see `galleryFor`). Phones:
 * a native scroll-snap strip (swipe, no JS physics) with a "1 de 2" counter;
 * from 768 px the same strip shows one image with thumbnails below. Every
 * frame has the same 11:14 ratio and reserved size. The slide animation lives
 * in the stylesheet, where the reduced-motion preference turns it off.
 */
export default function ProductGallery({ images, product, name }) {
    const trackRef = useRef(null);
    const [index, setIndex] = useState(0);
    const firstId = images[0]?.id;

    // A new color brings other photos; show the first one, without sliding there.
    useEffect(() => {
        trackRef.current?.scrollTo?.({ left: 0, behavior: 'instant' });
        // eslint-disable-next-line react-hooks/set-state-in-effect -- reset when the image set changes
        setIndex(0);
    }, [firstId]);

    const onScroll = () => {
        const track = trackRef.current;
        if (!track || !track.clientWidth) return;
        const next = Math.round(track.scrollLeft / track.clientWidth);
        if (next !== index) setIndex(Math.max(0, Math.min(images.length - 1, next)));
    };

    const goTo = (next) => {
        const track = trackRef.current;
        setIndex(next);
        track?.scrollTo?.({ left: next * track.clientWidth });
    };

    if (images.length === 0) {
        return <div className="st-photo st-photo--large"><span className="st-photo__missing">Foto indisponível</span></div>;
    }

    return (
        <div className="st-gallery">
            <div
                ref={trackRef}
                className="st-gallery__track"
                onScroll={onScroll}
                role="region"
                aria-roledescription="galeria"
                aria-label={`Fotos de ${name}`}
                tabIndex={0}
            >
                {images.map((image, position) => {
                    const sources = imageSources(image.src, image.width);
                    return (
                        <div key={image.id} className="st-gallery__slide">
                            <div className="st-photo st-photo--large">
                                <img
                                    src={sources.src}
                                    srcSet={sources.srcSet || undefined}
                                    sizes="(min-width: 980px) 560px, (min-width: 768px) 50vw, 100vw"
                                    width={image.width || 1000}
                                    height={image.height || 1500}
                                    alt={photoAlt(product, image)}
                                    loading={position === 0 ? 'eager' : 'lazy'}
                                    fetchPriority={position === 0 ? 'high' : undefined}
                                    decoding="async"
                                />
                            </div>
                        </div>
                    );
                })}
            </div>
            {images.length > 1 && (
                <>
                    <p className="st-gallery__counter" aria-hidden="true">{index + 1} de {images.length}</p>
                    <div className="st-gallery__thumbs" role="group" aria-label="Escolher foto">
                        {images.map((image, position) => (
                            <button
                                key={image.id}
                                type="button"
                                className="st-gallery__thumb"
                                aria-label={`Ver foto ${position + 1} de ${images.length}${image.view ? `: ${image.view}` : ''}`}
                                aria-current={position === index ? 'true' : undefined}
                                onClick={() => goTo(position)}
                            >
                                <img src={imageSources(image.src, image.width).thumb} alt="" width="64" height="81" loading="lazy" decoding="async" />
                            </button>
                        ))}
                    </div>
                </>
            )}
        </div>
    );
}
