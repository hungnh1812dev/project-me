import { render } from '@testing-library/react';

import { SITE_ICON_PATHS, SiteIcon, type SiteIconName } from './SiteIcon';

const NAMES = Object.keys(SITE_ICON_PATHS) as SiteIconName[];

describe('SiteIcon', () => {
  it('has the ten icons of the set', () => {
    expect(NAMES).toHaveLength(10);
  });

  it.each(NAMES)('renders %s as one hidden svg with its path', (name) => {
    const { container } = render(<SiteIcon name={name} />);
    const svgs = container.querySelectorAll('svg');
    expect(svgs).toHaveLength(1);
    const svg = svgs[0] as SVGSVGElement;
    expect(svg.getAttribute('aria-hidden')).toBe('true');
    expect(svg.getAttribute('focusable')).toBe('false');
    expect(svg.getAttribute('stroke')).toBe('currentColor');
    expect(svg.getAttribute('fill')).toBe('none');
    expect(svg.querySelector('path')?.getAttribute('d')).toBe(SITE_ICON_PATHS[name]);
  });

  it('applies className', () => {
    const { container } = render(<SiteIcon name="moon" className="text-foreground size-9" />);
    expect(container.querySelector('svg')?.classList.contains('size-9')).toBe(true);
  });
});
