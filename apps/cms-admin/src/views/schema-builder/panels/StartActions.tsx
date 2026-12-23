import { Button } from '@abyss/form-commons';
import { useScreenText } from '@config/locales';

export type StartKind = 'new' | 'import' | 'open';

interface StartActionsProps {
  isStarted: boolean;
  isSaveEnabled: boolean;
  onBegin: (kind: StartKind) => void;
}

/** The ways to start work: open a saved schema, import JSON, or begin a new type; the new-type button is primary only before work starts. */
export function StartActions({ isStarted, isSaveEnabled, onBegin }: StartActionsProps) {
  const copy = useScreenText('schemaBuilder').schemaBuilder;
  return (
    <div className="flex flex-wrap gap-2">
      {isSaveEnabled ? (
        <Button type="button" onClick={() => onBegin('open')}>
          {copy.start.openSchema}
        </Button>
      ) : null}
      <Button type="button" onClick={() => onBegin('import')}>
        {copy.start.importJson}
      </Button>
      <Button
        type="button"
        variant={isStarted ? 'secondary' : 'primary'}
        onClick={() => onBegin('new')}
      >
        {copy.start.newType}
      </Button>
    </div>
  );
}
