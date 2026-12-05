import { render, screen } from '@testing-library/react';

import { MediaPreview } from './MediaPreview';

const labels = { previewFallback: (name: string) => `Preview of ${name}`, videoBadge: 'Video' };
const base = {
  fileName: 'a',
  mimeType: 'image/png',
  url: 'https://cdn.test/a.png',
  thumbnailUrl: null,
  alt: null,
};

describe('MediaPreview', () => {
  it('shows an image from its url with the fallback alt', () => {
    render(<MediaPreview file={base} height="field" labels={labels} />);
    expect(screen.getByRole('img', { name: 'Preview of a' })).toHaveAttribute('src', base.url);
    expect(screen.queryByText('Video')).toBeNull();
  });

  it('prefers the thumbnail and the file alt', () => {
    render(
      <MediaPreview
        file={{ ...base, thumbnailUrl: 'https://cdn.test/t.png', alt: 'A cat' }}
        height="field"
        labels={labels}
      />,
    );
    expect(screen.getByRole('img', { name: 'A cat' })).toHaveAttribute(
      'src',
      'https://cdn.test/t.png',
    );
  });

  it('shows a video thumbnail with the badge', () => {
    render(
      <MediaPreview
        file={{ ...base, mimeType: 'video/mp4', thumbnailUrl: 'https://cdn.test/v.jpg' }}
        height="card"
        labels={labels}
      />,
    );
    expect(screen.getByRole('img')).toHaveAttribute('src', 'https://cdn.test/v.jpg');
    expect(screen.getByText('Video')).toBeInTheDocument();
  });

  it('shows a kind icon for a PDF and for a missing preview', () => {
    const { container, rerender } = render(
      <MediaPreview
        file={{ ...base, mimeType: 'application/pdf' }}
        height="field"
        labels={labels}
      />,
    );
    expect(screen.queryByRole('img')).toBeNull();
    expect(container.querySelector('svg.lucide-file-text')).not.toBeNull();
    rerender(
      <MediaPreview file={{ ...base, mimeType: undefined }} height="field" labels={labels} />,
    );
    expect(container.querySelector('svg.lucide-file')).not.toBeNull();
  });

  it('uses the height for each variant', () => {
    const { container, rerender } = render(
      <MediaPreview file={base} height="field" labels={labels} />,
    );
    expect(container.firstElementChild).toHaveClass('h-(--size-media-preview)');
    rerender(<MediaPreview file={base} height="card" labels={labels} />);
    expect(container.firstElementChild).toHaveClass('h-(--size-media-card-preview)');
  });

  it('renders the actions slot', () => {
    render(
      <MediaPreview
        file={base}
        height="field"
        labels={labels}
        actions={<button type="button">Replace file</button>}
      />,
    );
    expect(screen.getByRole('button', { name: 'Replace file' })).toBeInTheDocument();
  });

  it('draws the audio icon and badge for audio', () => {
    const { container } = render(
      <MediaPreview
        file={{ ...base, mimeType: 'audio/mpeg' }}
        height="card"
        labels={{ ...labels, audioBadge: 'Audio', pdfBadge: 'PDF' }}
      />,
    );
    expect(container.querySelectorAll('svg.lucide-music')).toHaveLength(2);
    expect(screen.getByText('Audio')).toBeInTheDocument();
    expect(container.querySelector('[data-slot="media-audio-badge"]')).not.toBeNull();
  });

  it('draws the PDF icon and badge for a PDF', () => {
    const { container } = render(
      <MediaPreview
        file={{ ...base, mimeType: 'application/pdf' }}
        height="card"
        labels={{ ...labels, audioBadge: 'Audio', pdfBadge: 'PDF' }}
      />,
    );
    expect(container.querySelectorAll('svg.lucide-file-text')).toHaveLength(2);
    expect(container.querySelector('[data-slot="media-pdf-badge"]')).toHaveTextContent('PDF');
  });

  it('draws the file icon and no badge for an unknown type or an image', () => {
    const all = { ...labels, audioBadge: 'Audio', pdfBadge: 'PDF' };
    const { container, rerender } = render(
      <MediaPreview file={{ ...base, mimeType: 'application/zip' }} height="card" labels={all} />,
    );
    expect(container.querySelector('svg.lucide-file')).not.toBeNull();
    expect(container.querySelector('[data-slot$="-badge"]')).toBeNull();
    rerender(<MediaPreview file={base} height="card" labels={all} />);
    expect(container.querySelector('[data-slot$="-badge"]')).toBeNull();
  });

  it('draws no audio or PDF badge without its label and keeps the video badge', () => {
    const { container, rerender } = render(
      <MediaPreview file={{ ...base, mimeType: 'audio/mpeg' }} height="card" labels={labels} />,
    );
    expect(container.querySelector('[data-slot$="-badge"]')).toBeNull();
    rerender(
      <MediaPreview
        file={{ ...base, mimeType: 'video/mp4', thumbnailUrl: 'https://cdn.test/v.jpg' }}
        height="card"
        labels={labels}
      />,
    );
    expect(container.querySelector('[data-slot="media-video-badge"]')).toHaveTextContent('Video');
  });
});
