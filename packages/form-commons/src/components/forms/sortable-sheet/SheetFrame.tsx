import * as React from 'react';
import { cn } from 'cn';

/** Cell looks shared by the sheet and its skeleton, so rows replace the skeleton without a shift. */
export const SHEET_HEADER_CELL_CLASSES =
  'border-border bg-muted text-muted-foreground h-10 border-b px-3 text-left font-medium whitespace-nowrap group-data-fits/sheet:sticky group-data-fits/sheet:top-(--table-header-top,0px) group-data-fits/sheet:z-10';
export const SHEET_CELL_CLASSES = 'border-border h-12 border-b px-3 py-1 group-last/row:border-b-0';

/** True while the table is no wider than its frame. */
function useTableFits(frameRef: React.RefObject<HTMLDivElement | null>): boolean {
  const [fits, setFits] = React.useState(false);

  React.useLayoutEffect(() => {
    const frame = frameRef.current;
    const table = frame?.querySelector('table');
    if (!frame || !table || typeof ResizeObserver === 'undefined') return undefined;
    const measure = () => setFits(table.offsetWidth <= frame.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(table);
    return () => observer.disconnect();
  }, [frameRef]);

  return fits;
}

/**
 * The box around a sheet's table. A table that fits keeps its header in view while the page
 * scrolls (`--table-header-top` is the height of what sticks above it); a wider one scrolls
 * sideways in the box, where a header cannot stick to the page.
 */
export function SheetFrame({ className, ...props }: React.ComponentProps<'div'>) {
  const frameRef = React.useRef<HTMLDivElement>(null);
  const fits = useTableFits(frameRef);
  return (
    <div
      ref={frameRef}
      data-fits={fits || undefined}
      className={cn(
        'group/sheet border-border bg-card relative rounded-md border',
        fits ? 'overflow-clip' : 'overflow-x-auto',
        className,
      )}
      {...props}
    />
  );
}
