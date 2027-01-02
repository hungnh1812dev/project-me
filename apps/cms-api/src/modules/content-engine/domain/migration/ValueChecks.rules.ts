import type { TablePlan } from '../Naming.rules';
import { qualified, quoteIdentifier } from './TableDdl.rules';

const ENUMERATION_TYPE = 'enumeration';
/** Documents a failed check names per column. */
const MAX_NAMED_DOCUMENTS = 10;
const BLOCK_TAG = '$value_check$';

/** One `enumeration` column whose stored values a migration checks (CM-19). */
export interface ValueCheck {
  table: string;
  column: string;
  options: readonly string[];
  /** The tables above a component table, nearest first, root last; empty for a root table. */
  parentTables: readonly string[];
  /** True for a new column: only a data step can have filled it. */
  needsDataStep: boolean;
}

/** The checks a diff needs; `previousTableOf` finds a table as it was, under its old name. */
export function planValueChecks(
  nextTables: readonly TablePlan[],
  previousTableOf: (name: string) => TablePlan | undefined,
): ValueCheck[] {
  const parentOf = new Map(nextTables.map(({ name, parentTable }) => [name, parentTable]));
  const parentsOf = (name: string): string[] => {
    const parent = parentOf.get(name) ?? null;
    return parent === null ? [] : [parent, ...parentsOf(parent)];
  };
  return nextTables.flatMap((table) => {
    const oldFields = new Map(
      previousTableOf(table.name)?.columns.map(({ name, field }) => [name, field]),
    );
    return table.columns.flatMap(({ name, field }) => {
      if (field.type !== ENUMERATION_TYPE) return [];
      const options = field.options ?? [];
      const old = oldFields.get(name);
      const isKept =
        old?.type === ENUMERATION_TYPE &&
        (old.options ?? []).every((option) => options.includes(option));
      if (isKept) return [];
      return [
        {
          table: table.name,
          column: name,
          options,
          parentTables: parentsOf(table.name),
          needsDataStep: old === undefined,
        },
      ];
    });
  });
}

/** The checks a file holds: those of new columns only next to a data step. */
export function activeValueChecks(
  checks: readonly ValueCheck[],
  hasDataStep: boolean,
): ValueCheck[] {
  return checks.filter(({ needsDataStep }) => hasDataStep || !needsDataStep);
}

/**
 * An option is free text, so it enters the statement as hex: only `0-9a-f`
 * can stand between the quotes, whatever the option holds.
 */
function optionSql(option: string): string {
  return `convert_from(decode('${Buffer.from(option, 'utf8').toString('hex')}', 'hex'), 'UTF8')`;
}

/** One row naming the column, the count and the documents, or no row when every value fits. */
function hitSql({ table, column, options, parentTables }: ValueCheck): string {
  const joins = parentTables.map(
    (parent, index) =>
      `      JOIN ${qualified(parent)} t${index + 1} ON t${index + 1}."id" = t${index}."parent_id"`,
  );
  const documentId = `t${parentTables.length}."document_id"::text`;
  const value = `t0.${quoteIdentifier(column)}`;
  return [
    `    SELECT '${table}.${column}: ' || count(*) || ' row(s) in ' || count(DISTINCT ${documentId}) || ' document(s): '`,
    `        || array_to_string((array_agg(DISTINCT ${documentId}))[1:${MAX_NAMED_DOCUMENTS}], ', ')`,
    `        || CASE WHEN count(DISTINCT ${documentId}) > ${MAX_NAMED_DOCUMENTS} THEN ', ...' ELSE '' END AS line`,
    `      FROM ${qualified(table)} t0`,
    ...joins,
    `      WHERE ${value} <> '' AND ${value} <> ALL (ARRAY[${options.map(optionSql).join(', ')}])`,
    '      HAVING count(*) > 0',
  ].join('\n');
}

/**
 * One block that raises when a stored value is outside its options (CM-19).
 * The comments above it show the options to the reviewer: JSON escapes line
 * breaks, so each stays one line. The error never holds a stored value.
 */
export function renderValueChecks(checks: readonly ValueCheck[]): string[] {
  if (checks.length === 0) return [];
  return [
    '',
    ...checks.map(
      ({ table, column, options }) =>
        `-- Value check ${table}.${column}: ${JSON.stringify(options)}`,
    ),
    `DO ${BLOCK_TAG}`,
    'DECLARE',
    '  hits text;',
    'BEGIN',
    "  SELECT string_agg(found.line, '; ') INTO hits FROM (",
    checks.map(hitSql).join('\n    UNION ALL\n'),
    '  ) AS found;',
    '  IF hits IS NOT NULL THEN',
    "    RAISE EXCEPTION USING MESSAGE = 'Stored values outside the options of their field. Correct these documents in cms-admin (draft and published), then migrate again: ' || hits;",
    '  END IF;',
    'END',
    `${BLOCK_TAG};`,
  ];
}
