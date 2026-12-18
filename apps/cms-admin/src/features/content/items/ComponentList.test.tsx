import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FormProvider, useForm } from 'react-hook-form';

import { MAX_COMPONENT_DEPTH } from '../Content.constants';
import type { FieldNode } from '../fields/FieldTree.rules';
import { ComponentList } from './ComponentList';
import { ItemOpenStateProvider } from './ItemOpenState.context';

const leaf = { children: [] } as unknown as Partial<FieldNode>;

const makeNode = (overrides: Partial<FieldNode> = {}): FieldNode =>
  ({
    uid: 'experience',
    name: 'experience',
    label: 'Experience',
    type: 'component',
    repeatable: true,
    children: [],
    ...leaf,
    ...overrides,
  }) as unknown as FieldNode;

function Harness({
  node,
  items = [],
  depth = 1,
}: {
  node: FieldNode;
  items?: unknown[];
  depth?: number;
}) {
  const form = useForm({ defaultValues: { experience: items } });
  return (
    <FormProvider {...form}>
      <ItemOpenStateProvider>
        <ComponentList node={node} name="experience" masked={new Set()} depth={depth} />
      </ItemOpenStateProvider>
    </FormProvider>
  );
}

const two = [{ __uid: 'a' }, { __uid: 'b' }];

describe('ComponentList', () => {
  it('shows one dashed add box when empty and appends an item on click', async () => {
    render(<Harness node={makeNode()} />);
    expect(screen.queryByRole('button', { name: /^add experience$/i })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Click to add experience' }));
    expect(screen.getByRole('button', { name: 'Remove experience 1' })).toBeInTheDocument();
  });

  it('adds by keyboard (Enter and Space)', async () => {
    render(<Harness node={makeNode()} />);
    const slot = screen.getByRole('button', { name: 'Click to add experience' });
    slot.focus();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Remove experience 1' })).toBeInTheDocument();
    await userEvent.keyboard(' ');
    expect(screen.getByRole('button', { name: 'Remove experience 2' })).toBeInTheDocument();
  });

  it('removes an item', async () => {
    render(<Harness node={makeNode()} items={two} />);
    await userEvent.click(screen.getByRole('button', { name: 'Remove experience 1' }));
    expect(screen.queryByRole('button', { name: 'Remove experience 2' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove experience 1' })).toBeInTheDocument();
  });

  it('moves items with up and down and disables them at the ends', async () => {
    render(<Harness node={makeNode()} items={two} />);
    expect(screen.getByRole('button', { name: 'Move experience 1 up' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move experience 2 down' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Move experience 1 down' }));
    const items = screen.getAllByRole('listitem');
    expect(
      within(items[1]!).getByRole('button', { name: 'Move experience 2 down' }),
    ).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move experience 2 up' })).toHaveFocus();
  });

  it('shows no move buttons for a single item', () => {
    render(<Harness node={makeNode()} items={[{ __uid: 'a' }]} />);
    expect(screen.queryByRole('button', { name: /Move experience/ })).toBeNull();
  });

  it('keeps the add slot below the items of a repeatable component', () => {
    render(<Harness node={makeNode()} items={two} />);
    const slot = screen.getByRole('button', { name: 'Click to add experience' });
    const list = screen.getByRole('list');
    expect(list.compareDocumentPosition(slot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('hides the add slot once a single component is filled', () => {
    render(<Harness node={makeNode({ repeatable: false })} items={[{ __uid: 'a' }]} />);
    expect(screen.queryByRole('button', { name: /Click to add/ })).toBeNull();
  });

  it.each([2, MAX_COMPONENT_DEPTH])('renders the same controls at depth %i', (depth) => {
    render(<Harness node={makeNode()} items={two} depth={depth} />);
    expect(screen.getByRole('button', { name: 'Remove experience 2' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move experience 1 down' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Click to add experience' })).toBeInTheDocument();
  });

  it('hides the add slot beyond the maximum depth', () => {
    render(<Harness node={makeNode()} depth={MAX_COMPONENT_DEPTH + 1} />);
    expect(screen.queryByRole('button', { name: /Click to add/ })).toBeNull();
  });

  describe('collapsing (CE-6)', () => {
    const titled = makeNode({
      titleField: 'role',
      children: [
        {
          uid: 'role',
          name: 'role',
          label: 'Role',
          type: 'string',
          path: 'experience.role',
          children: [],
        },
      ],
    } as unknown as Partial<FieldNode>);
    const stored = [
      { __uid: 'a', role: 'Engineer' },
      { __uid: 'b', role: 'Designer' },
    ];

    it('starts every stored item closed with the header text on the toggle', () => {
      render(<Harness node={titled} items={stored} />);
      const toggle = screen.getByRole('button', { name: '1: Engineer' });
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(document.getElementById(toggle.getAttribute('aria-controls')!)).toHaveAttribute(
        'hidden',
      );
    });

    it('toggles by click, Enter and Space', async () => {
      render(<Harness node={titled} items={stored} />);
      const toggle = screen.getByRole('button', { name: '1: Engineer' });
      await userEvent.click(toggle);
      expect(toggle).toHaveAttribute('aria-expanded', 'true');
      toggle.focus();
      await userEvent.keyboard('{Enter}');
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await userEvent.keyboard(' ');
      expect(toggle).toHaveAttribute('aria-expanded', 'true');
    });

    it('opens an added item and leaves the others closed', async () => {
      render(<Harness node={titled} items={stored} />);
      await userEvent.click(screen.getByRole('button', { name: 'Click to add experience' }));
      expect(screen.getByRole('button', { name: 'Experience 3' })).toHaveAttribute(
        'aria-expanded',
        'true',
      );
      expect(screen.getByRole('button', { name: '1: Engineer' })).toHaveAttribute(
        'aria-expanded',
        'false',
      );
    });

    it('keeps the open state with the item when it moves', async () => {
      render(<Harness node={titled} items={stored} />);
      await userEvent.click(screen.getByRole('button', { name: '1: Engineer' }));
      await userEvent.click(screen.getByRole('button', { name: 'Move experience 1 down' }));
      expect(screen.getByRole('button', { name: '2: Engineer' })).toHaveAttribute(
        'aria-expanded',
        'true',
      );
      expect(screen.getByRole('button', { name: '1: Designer' })).toHaveAttribute(
        'aria-expanded',
        'false',
      );
    });

    it('follows the typed title in the header', async () => {
      render(<Harness node={titled} items={stored} />);
      await userEvent.click(screen.getByRole('button', { name: '1: Engineer' }));
      const input = screen.getAllByRole('textbox')[0]!;
      await userEvent.clear(input);
      await userEvent.type(input, 'Lead');
      expect(screen.getByRole('button', { name: '1: Lead' })).toBeInTheDocument();
    });

    describe('one-line header (CE-7)', () => {
      const longTitle = 'x'.repeat(300);
      const longItems = [
        { __uid: 'a', role: longTitle },
        { __uid: 'b', role: 'Designer' },
      ];

      it('keeps the full long title as the toggle name', () => {
        render(<Harness node={titled} items={longItems} />);
        expect(screen.getByRole('button', { name: `1: ${longTitle}` })).toBeInTheDocument();
      });

      it('bounds the list, section and item columns and cuts only the header text', () => {
        render(<Harness node={titled} items={longItems} />);
        const toggle = screen.getByRole('button', { name: `1: ${longTitle}` });
        const item = toggle.closest('li')!;
        expect(item).toHaveClass('grid-cols-1');
        expect(item.closest('ol')).toHaveClass('grid-cols-1');
        expect(item.closest('section')).toHaveClass('grid-cols-1');
        expect(within(toggle).getByText(`1: ${longTitle}`)).toHaveClass('truncate');
        expect(screen.getByRole('button', { name: 'Remove experience 1' })).toHaveClass('shrink-0');
        const moveGroup = screen.getByRole('button', {
          name: 'Move experience 1 down',
        }).parentElement!;
        expect(moveGroup).toHaveClass('shrink-0');
      });

      it('bounds a nested item and section too', () => {
        render(<Harness node={titled} items={longItems} depth={2} />);
        const item = screen.getByRole('button', { name: `1: ${longTitle}` }).closest('li')!;
        expect(item).toHaveClass('grid-cols-1');
        expect(item.closest('section')).toHaveClass('grid-cols-1');
      });
    });

    it('renders a non-repeatable item with no toggle and an open body', () => {
      render(<Harness node={makeNode({ repeatable: false })} items={[{ __uid: 'a' }]} />);
      expect(screen.queryByRole('button', { name: /Experience 1$/ })).toBeNull();
      expect(screen.getByRole('heading', { name: 'Experience 1' })).toBeInTheDocument();
    });
  });
});
