import { render } from '@testing-library/react';

import { Richtext } from './Richtext';

describe('Richtext', () => {
  it('renders the given html and class', () => {
    const { container } = render(
      <Richtext html="<p>Hi <strong>there</strong></p>" className="x-class" />,
    );
    expect(container.querySelector('p strong')).toHaveTextContent('there');
    expect(container.firstElementChild).toHaveClass('x-class');
  });

  it('renders without a class', () => {
    const { container } = render(<Richtext html="<p>Hi</p>" />);
    expect(container.firstElementChild).not.toHaveAttribute('class');
  });
});
