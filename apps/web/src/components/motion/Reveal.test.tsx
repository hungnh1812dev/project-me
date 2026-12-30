import { renderToString } from 'react-dom/server';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DrawSteps } from './DrawSteps';
import { Reveal, RevealGroup } from './Reveal';

describe('the motion wrappers', () => {
  it('send the content visible from the server, as the element they are', () => {
    const html = renderToString(
      <>
        <Reveal as="h2" className="title">
          Heading
        </Reveal>
        <RevealGroup as="ul">
          <li>One</li>
        </RevealGroup>
        <DrawSteps as="ol">
          <li>Step</li>
        </DrawSteps>
      </>,
    );
    expect(html).toBe('<h2 class="title">Heading</h2><ul><li>One</li></ul><ol><li>Step</li></ol>');
  });

  it('take their children and add no element around them', () => {
    const { container } = render(
      <Reveal as="section" aria-label="Story">
        <p>Text</p>
      </Reveal>,
    );
    expect(container.children).toHaveLength(1);
    expect(screen.getByLabelText('Story').tagName).toBe('SECTION');
    expect(screen.getByText('Text').parentElement).toBe(screen.getByLabelText('Story'));
  });

  it('default to a div', () => {
    const { container } = render(<DrawSteps>Steps</DrawSteps>);
    expect(container.firstElementChild?.tagName).toBe('DIV');
  });
});
