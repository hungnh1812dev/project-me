import * as React from 'react';
import { cn } from 'cn';

import { Button, type ButtonProps } from '@/components/ui/Button';

export interface BulkAction {
  id: string;
  label: string;
  /** Follows the action's meaning: success, warning, destructive... */
  variant?: ButtonProps['variant'];
  disabled?: boolean | undefined;
  loading?: boolean | undefined;
  onClick: () => void;
}

export interface BulkActionBarLabels {
  /** Accessible name of the region. */
  region: string;
  /** "3 selected". */
  selected: (count: number) => string;
  clear: string;
}

export interface BulkActionBarProps {
  selectedCount: number;
  actions: readonly BulkAction[];
  onClear: () => void;
  labels: BulkActionBarLabels;
  /** Disables clearing and the actions while a bulk request runs. */
  busy?: boolean | undefined;
  className?: string | undefined;
}

/** How long the bar stays after the last row is unselected; not shorter than its exit animation. */
const EXIT_REMOVAL_DELAY_MS = 150;

/** The last count above zero, kept until the exit animation has run; 0 = nothing to show. */
function useLingeringCount(selectedCount: number): number {
  const [shownCount, setShownCount] = React.useState(selectedCount);
  if (selectedCount > 0 && selectedCount !== shownCount) setShownCount(selectedCount);

  React.useEffect(() => {
    if (selectedCount > 0) return undefined;
    const removal = setTimeout(() => setShownCount(0), EXIT_REMOVAL_DELAY_MS);
    return () => clearTimeout(removal);
  }, [selectedCount]);

  return selectedCount > 0 ? selectedCount : shownCount;
}

/**
 * Toolbar over a table with the count of selected rows and what can be done
 * with them. Renders nothing while no row is selected. One line at every width
 * (it scrolls sideways when narrow), so it never pushes the table.
 */
function BulkActionBar({
  selectedCount,
  actions,
  onClear,
  labels,
  busy = false,
  className,
}: BulkActionBarProps) {
  const shownCount = useLingeringCount(selectedCount);
  if (shownCount === 0) return null;
  const isLeaving = selectedCount === 0;
  return (
    <section
      aria-label={labels.region}
      aria-hidden={isLeaving || undefined}
      inert={isLeaving}
      className={cn(
        'border-border bg-muted rounded-control flex h-12 items-center gap-4 overflow-x-auto border px-3',
        isLeaving ? 'animate-bar-out' : 'animate-bar-in',
        className,
      )}
    >
      <output className="text-sm font-medium whitespace-nowrap tabular-nums">
        {labels.selected(shownCount)}
      </output>
      <div className="flex items-center gap-2">
        {actions.map((action) => (
          <Button
            key={action.id}
            type="button"
            size="sm"
            variant={action.variant ?? 'secondary'}
            disabled={busy || action.disabled}
            loading={action.loading ?? false}
            onClick={action.onClick}
          >
            {action.label}
          </Button>
        ))}
      </div>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="ml-auto"
        disabled={busy}
        onClick={onClear}
      >
        {labels.clear}
      </Button>
    </section>
  );
}

export { BulkActionBar };
