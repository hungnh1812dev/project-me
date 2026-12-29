import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { blockViewOf, SectionBlock, type SectionBlockContent } from './SectionBlock';

function block(kind: string, data: unknown): SectionBlockContent {
  return { componentUid: `${kind}-1`, kind, body: null, image: null, caption: null, data };
}

function texts(count: number, make: (index: number) => unknown): unknown[] {
  return Array.from({ length: count }, (_, index) => make(index));
}

function drawn(content: SectionBlockContent) {
  const view = blockViewOf(content, 'Section');
  if (view === null) throw new Error('block was left out');
  return render(<SectionBlock block={view} />);
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('blockViewOf limits (AM-15)', () => {
  it.each([
    [
      'points over 12 items',
      block('points', { items: texts(13, (i) => ({ title: `T${i}`, text: 'x' })) }),
    ],
    [
      'points with a title over 80 characters',
      block('points', { items: [{ title: 'a'.repeat(81), text: 'x' }] }),
    ],
    ['table over 20 rows', block('table', { rows: texts(21, (i) => [`n${i}`, 'v']) })],
    ['table value over 200 characters', block('table', { rows: [['n', 'v'.repeat(201)]] })],
    ['flow with one step', block('flow', { steps: [{ title: 'a' }] })],
    ['flow over 8 steps', block('flow', { steps: texts(9, (i) => ({ title: `s${i}` })) })],
    [
      'sequence naming no lane',
      block('sequence', { lanes: ['A', 'B'], messages: [{ from: 'A', to: 'C', text: 'x' }] }),
    ],
    [
      'sequence with repeated lane names',
      block('sequence', { lanes: ['A', 'A'], messages: [{ from: 'A', to: 'A', text: 'x' }] }),
    ],
    [
      'sequence over 4 lanes',
      block('sequence', {
        lanes: ['A', 'B', 'C', 'D', 'E'],
        messages: [{ from: 'A', to: 'B', text: 'x' }],
      }),
    ],
    [
      'sequence over 16 messages',
      block('sequence', {
        lanes: ['A', 'B'],
        messages: texts(17, () => ({ from: 'A', to: 'B', text: 'x' })),
      }),
    ],
    [
      'layers over 6 rows',
      block('layers', { rows: texts(7, () => ({ boxes: [{ title: 'b' }] })) }),
    ],
    [
      'layers with 5 boxes in a row',
      block('layers', { rows: [{ boxes: texts(5, () => ({ title: 'b' })) }] }),
    ],
    [
      'roles with one role',
      block('roles', { document: 'd', roles: [{ name: 'a', note: 'n', answer: 'x' }] }),
    ],
    [
      'roles with repeated names',
      block('roles', {
        document: 'd',
        roles: [
          { name: 'a', note: 'n', answer: 'x' },
          { name: 'a', note: 'n', answer: 'y' },
        ],
      }),
    ],
    [
      'roles with a document over 1200 characters',
      block('roles', {
        document: 'd'.repeat(1201),
        roles: [
          { name: 'a', note: 'n', answer: 'x' },
          { name: 'b', note: 'n', answer: 'y' },
        ],
      }),
    ],
  ])('leaves out %s and logs the section and kind only', (_name, content) => {
    expect(blockViewOf(content, 'Section')).toBeNull();
    expect(console.warn).toHaveBeenCalledWith(
      `[about-me] block left out: section "Section", kind "${content.kind}"`,
    );
  });

  it('leaves out a kind that names an inherited property', () => {
    expect(blockViewOf(block('constructor', {}), 'Section')).toBeNull();
  });
});

describe('the diagram blocks (AM-15)', () => {
  it('draws a flow as an ordered list of its steps', () => {
    drawn(block('flow', { steps: [{ title: 'Write', text: 'Draft it' }, { title: 'Publish' }] }));
    const items = screen.getAllByRole('listitem');
    expect(items[0]?.textContent).toBe('WriteDraft it');
    expect(items[1]?.textContent).toContain('Publish');
  });

  it('draws a sequence with its lanes and each message with its two lanes, in order', () => {
    drawn(
      block('sequence', {
        lanes: ['Browser', 'API'],
        messages: [
          { from: 'Browser', to: 'API', text: 'Sign in' },
          { from: 'API', to: 'Browser', text: 'Cookie set' },
        ],
      }),
    );
    expect(screen.getAllByRole('list')).toHaveLength(2);
    const messages = screen.getAllByRole('listitem').slice(2);
    expect(messages[0]?.textContent).toContain('Sign in');
    expect(messages[1]?.textContent).toContain('Cookie set');
  });

  it('draws layers with a labelled arrow below every row but the last', () => {
    drawn(
      block('layers', {
        rows: [
          { boxes: [{ title: 'Web', items: ['Next.js'] }], arrowsBelow: ['GraphQL'] },
          { boxes: [{ title: 'API', text: 'NestJS' }], arrowsBelow: ['ignored'] },
        ],
      }),
    );
    expect(screen.getByText('GraphQL')).toBeInTheDocument();
    expect(screen.queryByText('ignored')).toBeNull();
    expect(screen.getByText('Next.js')).toBeInTheDocument();
  });

  it('shows the first role at once and another role by keyboard, keeping line breaks as text', async () => {
    const user = userEvent.setup();
    drawn(
      block('roles', {
        document: '{\n  "a": 1\n}',
        roles: [
          { name: 'Editor', note: 'Edits', answer: 'editor sees\nall' },
          { name: 'Reader', note: 'Reads', answer: 'reader sees one' },
        ],
      }),
    );
    expect(screen.getByRole('button', { name: 'Editor' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/editor sees/)).toBeInTheDocument();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Editor' })).toHaveFocus();
    await user.tab();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Reader' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('reader sees one')).toBeInTheDocument();
    expect(screen.queryByText(/editor sees/)).toBeNull();
  });
});

describe('client modules of the blocks (AM-15)', () => {
  it('export only components, since a server import of any other value is a client reference', async () => {
    const sources = import.meta.glob<string>('./*.tsx', { query: '?raw', import: 'default' });
    const modules = import.meta.glob<Record<string, unknown>>('./*.tsx');
    for (const [path, loadSource] of Object.entries(sources)) {
      if (!(await loadSource()).startsWith("'use client'")) continue;
      const exported = await modules[path]?.();
      for (const [name, value] of Object.entries(exported ?? {})) {
        expect(typeof value, `${path} exports ${name}`).toBe('function');
      }
    }
  });
});
