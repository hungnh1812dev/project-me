import { useEffect } from 'react';
import { JsonInput } from '@abyss/form-commons';
import { useFormContext } from 'react-hook-form';

import { PAGE_METADATA_KEY_PATHS } from '../Content.constants';
import type { FieldRenderProps } from './Field.registry';
import { pageMetadataProblemOf, type PageMetadataProblem } from './PageMetadata.rules';

type PageMetadataCopy = FieldRenderProps['copy']['pageMetadata'];

const SERVER_ERROR_TYPE = 'server';

function problemMessage(problem: PageMetadataProblem, text: PageMetadataCopy['problems']): string {
  const { path, kind, limit = 0 } = problem;
  switch (kind) {
    case 'notObject':
      return text.notObject;
    case 'tooLong':
      return text.tooLong(path, limit);
    case 'tooMany':
      return text.tooMany(path, limit);
    default:
      return text[kind](path);
  }
}

/**
 * The `metadata` field (CE-24): one JSON editor that checks what cms-api checks (CM-18), with the keys
 * it takes and the spread rule (WEB-16) under it.
 */
export function PageMetadataInput({ name, label, copy }: FieldRenderProps) {
  const text = copy.pageMetadata;
  const { clearErrors, watch, getFieldState, trigger } = useFormContext();

  useEffect(() => {
    // An edit makes the refusal the API gave for the earlier value stale.
    const subscription = watch((_values, { name: changed }) => {
      if (changed === name && getFieldState(name).error?.type === SERVER_ERROR_TYPE) {
        clearErrors(name);
      }
    });
    return () => subscription.unsubscribe();
  }, [name, watch, getFieldState, clearErrors]);

  return (
    <JsonInput
      name={name}
      label={label}
      invalidMessage={copy.invalidJson}
      onBlur={() => void trigger(name)}
      placeholder={text.placeholder}
      description={
        <>
          {text.keysHelp}{' '}
          <span className="font-mono break-words">{PAGE_METADATA_KEY_PATHS.join(', ')}</span>.{' '}
          {text.imagesHelp} {text.spreadHelp}
        </>
      }
      rules={{
        validate: (value: unknown) => {
          const problem = pageMetadataProblemOf(typeof value === 'string' ? value : '');
          return problem === null ? true : problemMessage(problem, text.problems);
        },
      }}
    />
  );
}
