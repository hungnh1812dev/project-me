import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { DiffViewerBlock } from './DiffViewerBlock';

function setup(choice: 'server' | 'client' = 'client') {
  const onChoiceChange = vi.fn<(side: string) => void>();
  render(
    <DiffViewerBlock
      name="d1"
      title="Position"
      changeLabel="Changed"
      server={{ label: 'Saved version', content: 'Engineer' }}
      client={{ label: 'Your version', content: null }}
      choice={choice}
      onChoiceChange={onChoiceChange}
      emptyText="No value"
    />,
  );
  return { onChoiceChange };
}

describe('DiffViewerBlock', () => {
  it('shows both sides, with empty text for a missing value', () => {
    setup();
    expect(screen.getByRole('group', { name: 'Position' })).toBeInTheDocument();
    expect(screen.getByText('Engineer')).toBeInTheDocument();
    expect(screen.getByText('No value')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Your version/ })).toBeChecked();
  });

  it('reports the chosen side', async () => {
    const { onChoiceChange } = setup();
    await userEvent.click(screen.getByRole('radio', { name: /Saved version/ }));
    expect(onChoiceChange).toHaveBeenCalledWith('server');
  });

  describe('changed words', () => {
    const changedWordText = {
      savedPrefix: 'Saved changed:',
      minePrefix: 'Yours changed:',
      count: (n: number) => `${n} changed words`,
    };
    const savedSegments = [
      { text: 'The', isChanged: false },
      { text: ' ', isChanged: false },
      { text: 'brown', isChanged: true },
    ];
    const mineSegments = [
      { text: 'The', isChanged: false },
      { text: ' ', isChanged: false },
      { text: 'red', isChanged: true },
      { text: ' ', isChanged: false },
      { text: 'fox', isChanged: true },
    ];

    function setupMarked(withSegments = true) {
      const onChoiceChange = vi.fn<(side: string) => void>();
      render(
        <DiffViewerBlock
          name="d2"
          title="Title"
          changeLabel="Changed"
          server={{
            label: 'Saved version',
            content: 'The brown',
            ...(withSegments && { segments: savedSegments }),
          }}
          client={{
            label: 'Your version',
            content: 'The red fox',
            ...(withSegments && { segments: mineSegments }),
          }}
          choice="client"
          onChoiceChange={onChoiceChange}
          emptyText="No value"
          changedWordText={changedWordText}
        />,
      );
      return { onChoiceChange };
    }

    it('marks the changed words with the side look and a hidden prefix', () => {
      setupMarked();
      const [saved, ...mine] = screen.getAllByText(/brown|red|fox/, { selector: 'mark' });
      expect(saved).toHaveClass('bg-warning-soft', 'decoration-dotted', 'font-medium');
      expect(saved?.querySelector('.sr-only')).toHaveTextContent('Saved changed:');
      expect(mine).toHaveLength(2);
      for (const mark of mine) {
        expect(mark).toHaveClass('bg-success-soft', 'decoration-solid');
        expect(mark.querySelector('.sr-only')).toHaveTextContent('Yours changed:');
      }
    });

    it('ends each side that has marks with the hidden count', () => {
      setupMarked();
      expect(screen.getByText('1 changed words')).toHaveClass('sr-only');
      expect(screen.getByText('2 changed words')).toHaveClass('sr-only');
    });

    it('shows no mark and no count without segments', () => {
      setupMarked(false);
      expect(document.querySelector('mark')).toBeNull();
      expect(screen.queryByText(/changed words/)).not.toBeInTheDocument();
      expect(screen.getByText('The red fox')).toBeInTheDocument();
    });

    it('shows no count for a side with no changed word', () => {
      render(
        <DiffViewerBlock
          name="d3"
          title="Title"
          changeLabel="Changed"
          server={{
            label: 'Saved version',
            content: 'a',
            segments: [{ text: 'a', isChanged: false }],
          }}
          client={{
            label: 'Your version',
            content: 'a',
            segments: [{ text: 'a', isChanged: false }],
          }}
          choice="client"
          onChoiceChange={vi.fn<(side: string) => void>()}
          emptyText="No value"
          changedWordText={changedWordText}
        />,
      );
      expect(document.querySelector('mark')).toBeNull();
      expect(screen.queryByText(/changed words/)).not.toBeInTheDocument();
    });

    it('keeps the radio choice working with marks', async () => {
      const { onChoiceChange } = setupMarked();
      await userEvent.click(screen.getByRole('radio', { name: /Saved version/ }));
      expect(onChoiceChange).toHaveBeenCalledWith('server');
    });
  });
});
