import { ImageGallery, type GalleryImage } from '../src/gallery';

export const GALLERY_SECTION_LINKS = [
  { id: 'gallery-counts', title: 'Image gallery, 1, 2, 5 and 20 images' },
  { id: 'gallery-resizable', title: 'Image gallery in a resizable box' },
];

const COUNTS = [1, 2, 5, 20] as const;
const RESIZABLE_COUNT = 12;
const IMAGE_WIDTH_PX = 640;
const IMAGE_HEIGHT_PX = 360;

/** Placeholder pictures of changing shape, drawn in the page itself so the playground needs no network. */
function imageOf(at: number): GalleryImage {
  const isTall = at % 3 === 1;
  const width = isTall ? IMAGE_HEIGHT_PX : IMAGE_WIDTH_PX;
  const hue = (at * 47) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${IMAGE_HEIGHT_PX}"><rect width="100%" height="100%" fill="hsl(${hue} 35% 65%)"/><text x="50%" y="50%" font-size="48" text-anchor="middle" dominant-baseline="middle" fill="white">${at + 1}</text></svg>`;
  return { src: `data:image/svg+xml,${encodeURIComponent(svg)}`, alt: `Picture ${at + 1}` };
}

function imagesOf(count: number): GalleryImage[] {
  return Array.from({ length: count }, (_, at) => imageOf(at));
}

export function GallerySections() {
  return (
    <>
      <section className="pg-section" id="gallery-counts">
        <h2>Image gallery, 1, 2, 5 and 20 images</h2>
        <p className="pg-note">
          One image is plain, two share two columns, more show a main image over a strip; the
          buttons appear only when the thumbnails overflow the strip.
        </p>
        {COUNTS.map((count) => (
          <div key={count} className="pg-box">
            <p className="pg-note">{count} images</p>
            <ImageGallery images={imagesOf(count)} />
          </div>
        ))}
      </section>
      <section className="pg-section" id="gallery-resizable">
        <h2>Image gallery in a resizable box</h2>
        <p className="pg-note">Drag the corner: the strip turns active at the overflow point.</p>
        <div className="pg-box pg-box--resizable">
          <ImageGallery images={imagesOf(RESIZABLE_COUNT)} />
        </div>
      </section>
    </>
  );
}
