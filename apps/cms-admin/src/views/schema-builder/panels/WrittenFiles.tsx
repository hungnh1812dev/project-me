import { useScreenText } from '@config/locales';
import type { SchemaSaveResult } from '@features/content-types';

interface WrittenFilesProps {
  heading: string;
  filesLabel: string;
  result: SchemaSaveResult;
}

/** What a save or a delete changed in the schema folder, and what to do next (SB-14). */
export function WrittenFiles({ heading, filesLabel, result }: WrittenFilesProps) {
  const copy = useScreenText('schemaBuilder').schemaBuilder.export;
  return (
    <div className="grid gap-2 border-t border-border pt-3">
      <h3 className="m-0 text-sm font-medium">{heading}</h3>
      <p className="m-0 text-sm font-medium">{filesLabel}</p>
      <ul className="m-0 grid min-w-0 gap-1 pl-5 text-sm text-muted-foreground">
        {result.files.map((file) => (
          <li key={file} className="min-w-0 break-all">
            <code>{file}</code>
          </li>
        ))}
      </ul>
      <p className="m-0 text-sm text-muted-foreground">
        {result.migration === null
          ? copy.save.result.noMigration
          : copy.save.result.migration(result.migration)}
      </p>
      <h3 className="m-0 text-sm font-medium">{copy.nextSteps.heading}</h3>
      <ol className="m-0 grid gap-1 pl-5 text-sm text-muted-foreground">
        {copy.save.result.nextSteps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </div>
  );
}
