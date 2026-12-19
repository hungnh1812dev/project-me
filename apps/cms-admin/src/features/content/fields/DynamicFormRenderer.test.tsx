import { EN_TEXT } from '@config/locales/en';
import { render, screen } from '@testing-library/react';
import { FormProvider, useForm } from 'react-hook-form';

import { FIELD_COLUMN_SPAN } from '../Content.constants';
import { ItemOpenStateProvider } from '../items/ItemOpenState.context';
import { DynamicFormRenderer } from './DynamicFormRenderer';
import type { FieldNode } from './FieldTree.rules';

const field = (name: string, width: FieldNode['width'], children: FieldNode[] = []): FieldNode => ({
  name,
  path: name,
  type: children.length > 0 ? 'component' : 'text',
  label: name,
  width,
  repeatable: true,
  children,
});

function Harness({ fields, masked = [] }: { fields: FieldNode[]; masked?: string[] }) {
  const form = useForm();
  return (
    <FormProvider {...form}>
      <ItemOpenStateProvider>
        <DynamicFormRenderer fields={fields} masked={new Set(masked)} />
      </ItemOpenStateProvider>
    </FormProvider>
  );
}

describe('DynamicFormRenderer field widths', () => {
  it('puts each field in a 6-column grid cell sized by its width', () => {
    const { container } = render(
      <Harness fields={[field('third', '1/3'), field('half', '1/2'), field('whole', 'full')]} />,
    );
    const cells = [...container.querySelectorAll('input')].map((input) =>
      input.closest('[class*="col-span"]'),
    );
    expect(cells.map((cell) => cell?.className)).toEqual([
      FIELD_COLUMN_SPAN['1/3'],
      FIELD_COLUMN_SPAN['1/2'],
      FIELD_COLUMN_SPAN.full,
    ]);
    expect(container.firstElementChild).toHaveClass('grid-cols-1', 'sm:grid-cols-6');
  });

  it('spans the whole row for a component group', () => {
    const { container } = render(<Harness fields={[field('items', '1/3', [field('a', '1/3')])]} />);
    expect(container.querySelector('section')?.parentElement).toHaveClass(FIELD_COLUMN_SPAN.full);
  });
});

describe('DynamicFormRenderer locked field', () => {
  it('shows a masked field as a read-only protected input with its hint', () => {
    const { container } = render(<Harness fields={[field('phone', 'full')]} masked={['phone']} />);
    const input = screen.getByLabelText('phone');
    expect(input).toHaveAttribute('readonly');
    expect(input).toHaveValue('Protected (***)');
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(container.querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    expect(container.textContent).toContain(EN_TEXT.content.protectedHint);
  });
});
