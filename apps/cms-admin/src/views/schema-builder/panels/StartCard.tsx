import type { ReactNode } from 'react';
import { Card } from '@abyss/form-commons';
import { useScreenText } from '@config/locales';
import type { SchemaSaveResult } from '@features/content-types';

import { WrittenFiles } from './WrittenFiles';

interface StartCardProps {
  actions: ReactNode;
  /** Set right after a type was deleted: the page is back at its start and says what changed. */
  deleted: SchemaSaveResult | null;
}

/** The deleted type's button is gone, so the result takes the focus. */
const focusOnShow = (element: HTMLElement | null) => element?.focus();

/** The page before any work is started (SB-2). */
export function StartCard({ actions, deleted }: StartCardProps) {
  const { schemaBuilder: copy, schemaDelete: deleteCopy } = useScreenText('schemaBuilder');
  return (
    <Card className="grid justify-items-start gap-3">
      <div className="grid gap-1">
        <p className="m-0 text-sm font-medium">{copy.start.title}</p>
        <p className="m-0 max-w-prose text-sm text-muted-foreground">{copy.start.hint}</p>
      </div>
      {actions}
      {deleted === null ? null : (
        <section
          ref={focusOnShow}
          tabIndex={-1}
          aria-label={deleteCopy.result}
          className="w-full outline-none"
        >
          <WrittenFiles
            heading={deleteCopy.result}
            filesLabel={deleteCopy.files}
            result={deleted}
          />
        </section>
      )}
    </Card>
  );
}
