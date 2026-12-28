import { useState } from 'react';

import { DEFAULT_LABELS, fillLabel, type Labels, type Slider, type SliderOptions } from '../engine';
import { AbSlider, useSliderState } from '../react';

export interface GalleryImage {
  src: string;
  alt: string;
}

export type GalleryLabels = Partial<
  Pick<Labels, 'gallery' | 'showImage' | 'previousImage' | 'nextImage'>
>;

export interface ImageGalleryProps {
  images: readonly GalleryImage[];
  /** Overrides of the texts; the defaults are in `DEFAULT_LABELS` (AS-36). */
  labels?: GalleryLabels;
  className?: string;
}

const PAIR_SIZE = 2;

/** Bounded strip centred on the selected thumbnail; active only when the thumbnails overflow it (RT-7, AS-7). */
const STRIP_OPTIONS: SliderOptions = { loop: false, align: 'center', fillMarginPx: 0 };

function joinClasses(...names: Array<string | undefined>): string {
  return names.filter(Boolean).join(' ');
}

interface ThumbnailStripProps {
  images: readonly GalleryImage[];
  selectedIndex: number;
  onSelect: (index: number) => void;
  texts: Pick<Labels, 'gallery' | 'showImage' | 'previousImage' | 'nextImage'>;
}

function ThumbnailStrip({ images, selectedIndex, onSelect, texts }: ThumbnailStripProps) {
  const [slider, setSlider] = useState<Slider>();
  const { isActive } = useSliderState(slider);
  const lastIndex = images.length - 1;

  const select = (index: number) => {
    onSelect(index);
    slider?.slideTo(index);
  };

  return (
    <div className="ab-slider-gallery__strip">
      {isActive && (
        <button
          type="button"
          className="ab-slider-gallery__nav"
          aria-label={texts.previousImage}
          disabled={selectedIndex <= 0}
          onClick={() => select(selectedIndex - 1)}
        >
          <span aria-hidden="true">‹</span>
        </button>
      )}
      <AbSlider
        label={texts.gallery}
        options={STRIP_OPTIONS}
        classNames={{ root: 'ab-slider-gallery__thumbs' }}
        onReady={setSlider}
        onChange={({ index }) => onSelect(index)}
      >
        {images.map((image, index) => (
          <div key={index} className="ab-slider-gallery__thumb-slide">
            <button
              type="button"
              className="ab-slider-gallery__thumb"
              aria-label={fillLabel(texts.showImage, { n: index + 1, count: images.length })}
              aria-current={index === selectedIndex ? 'true' : undefined}
              onClick={() => select(index)}
            >
              <img src={image.src} alt="" draggable={false} />
            </button>
          </div>
        ))}
      </AbSlider>
      {isActive && (
        <button
          type="button"
          className="ab-slider-gallery__nav"
          aria-label={texts.nextImage}
          disabled={selectedIndex >= lastIndex}
          onClick={() => select(selectedIndex + 1)}
        >
          <span aria-hidden="true">›</span>
        </button>
      )}
    </div>
  );
}

/** A richtext image gallery (RT-7, D38): one image, two columns, or a main image over a thumbnail strip. */
export function ImageGallery({ images, labels, className }: ImageGalleryProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const texts = { ...DEFAULT_LABELS, ...labels };
  const [firstImage] = images;
  if (!firstImage) return null;
  if (images.length === 1) {
    return (
      <img
        className={joinClasses('ab-slider-gallery__single', className)}
        src={firstImage.src}
        alt={firstImage.alt}
      />
    );
  }

  const selectedImage = images[Math.min(selectedIndex, images.length - 1)] ?? firstImage;
  const isPair = images.length === PAIR_SIZE;
  return (
    <fieldset
      aria-label={texts.gallery}
      className={joinClasses(
        'ab-slider-gallery',
        isPair ? 'ab-slider-gallery--pair' : undefined,
        className,
      )}
    >
      {isPair ? (
        images.map((image, index) => (
          <img key={index} className="ab-slider-gallery__cell" src={image.src} alt={image.alt} />
        ))
      ) : (
        <>
          <div className="ab-slider-gallery__main">
            <img src={selectedImage.src} alt={selectedImage.alt} />
          </div>
          <ThumbnailStrip
            images={images}
            selectedIndex={selectedIndex}
            onSelect={setSelectedIndex}
            texts={texts}
          />
        </>
      )}
    </fieldset>
  );
}
