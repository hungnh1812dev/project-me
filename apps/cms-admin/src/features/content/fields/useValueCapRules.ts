import type { ScreenText } from '@config/locales';
import { useFormContext } from 'react-hook-form';

import { valueCapProblemOf, type ValueCapProblem } from './ValueCaps.rules';

type ValueCapsCopy = ScreenText<'content'>['content']['valueCaps'];

const BYTES_PER_KIB = 1024;
const countFormat = new Intl.NumberFormat();

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function problemMessage(problem: ValueCapProblem, copy: ValueCapsCopy): string {
  switch (problem.kind) {
    case 'tooLong':
      return copy.tooLong(countFormat.format(problem.limit), countFormat.format(problem.actual));
    case 'tooLarge':
      return copy.tooLarge(problem.limit / BYTES_PER_KIB);
    case 'tooDeep':
      return copy.tooDeep(problem.limit);
  }
}

/**
 * Validation rules for a capped field. A value stored before the caps does not
 * block the form while its top-level field is unchanged, because only changed
 * top-level fields are sent (`toDocumentTree`).
 */
export function useValueCapRules(name: string, type: string, copy: ValueCapsCopy) {
  const { defaultValues } = useFormContext().formState;
  const [topLevelName = name] = name.split('.');
  return {
    validate: (value: unknown, formValues: Record<string, unknown>): true | string => {
      const problem = valueCapProblemOf(type, value);
      if (problem === null) return true;
      if (same(formValues[topLevelName], defaultValues?.[topLevelName])) return true;
      return problemMessage(problem, copy);
    },
  };
}
