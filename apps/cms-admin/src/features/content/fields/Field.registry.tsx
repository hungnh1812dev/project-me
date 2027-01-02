import type { ReactNode } from 'react';
import {
  DatePicker,
  DateTimePicker,
  JsonInput,
  NumberInput,
  SelectInput,
  SwitchInput,
  TextAreaInput,
  TextInput,
  TimePicker,
} from '@abyss/form-commons';
import type { ScreenText } from '@config/locales';
import { formatDateTime } from '@lib/DateFormat.rules';
import { get, useFormContext, useWatch } from 'react-hook-form';

import { MediaField, mediaToApi, mediaToForm } from '../../media';
import { FIELD_TYPE, MASKED_VALUE } from '../Content.constants';
import {
  booleanToForm,
  datetimeToApi,
  datetimeToForm,
  jsonToApi,
  jsonToForm,
  numberToApi,
  numberToForm,
  textToApi,
  textToForm,
} from './FieldValues.rules';
import { PageMetadataInput } from './PageMetadataInput';
import { RichtextField } from './RichtextField';
import { useValueCapRules } from './useValueCapRules';

type ContentCopy = ScreenText<'content'>['content'];

export interface FieldRenderProps {
  /** Form path including item indexes (`experience.0.company`). */
  name: string;
  label: string;
  /** Allowed values of an `enumeration` field. */
  options?: readonly string[] | undefined;
  /** Kinds a `media` field allows; other types ignore it. */
  allowedKinds?: readonly string[] | undefined;
  /** A required `enumeration` offers no empty choice once it holds a value. */
  isRequired?: boolean | undefined;
  /** An `integer` with it refuses a value below 0. */
  isUnsigned?: boolean | undefined;
  copy: ContentCopy;
}

/** How one scalar field type is shown, edited and sent. */
export interface FieldAdapter {
  /** False: shown read-only and never sent (editor not built yet). */
  editable: boolean;
  toForm: (value: unknown) => unknown;
  /** Form value -> API value; null clears the field. */
  toApi: (value: unknown) => unknown;
  render: (props: FieldRenderProps) => ReactNode;
  /** Text for a present list cell; defaults to plain strings and numbers. */
  formatForList?: (value: unknown, copy: ContentCopy) => string | null;
  /** True: the type can be a list column the API sorts by. */
  isSortable?: boolean;
  /** Column alignment in the list; defaults to left. */
  listAlignment?: 'left' | 'right';
}

const identity = (value: unknown): unknown => value ?? null;

function CappedTextInput({ name, label, copy }: FieldRenderProps) {
  const rules = useValueCapRules(name, FIELD_TYPE.TEXT, copy.valueCaps);
  return <TextInput name={name} label={label} rules={rules} />;
}

function CappedTextArea({ name, label, copy }: FieldRenderProps) {
  const rules = useValueCapRules(name, FIELD_TYPE.STRING, copy.valueCaps);
  return <TextAreaInput name={name} label={label} rows={4} rules={rules} />;
}

function CappedJsonInput({ name, label, copy }: FieldRenderProps) {
  const rules = useValueCapRules(name, FIELD_TYPE.JSON, copy.valueCaps);
  return <JsonInput name={name} label={label} invalidMessage={copy.invalidJson} rules={rules} />;
}

function CappedRichtext({ name, label, copy }: FieldRenderProps) {
  const rules = useValueCapRules(name, FIELD_TYPE.RICHTEXT, copy.valueCaps);
  return (
    <RichtextField
      name={name}
      label={label}
      rules={rules}
      labels={copy.richtext}
      galleryLabels={copy.richtextGallery}
      loadingLabel={copy.richtextLoading}
    />
  );
}

const text: FieldAdapter = {
  editable: true,
  isSortable: true,
  toForm: textToForm,
  toApi: textToApi,
  render: (props) => <CappedTextInput {...props} />,
};

const longText: FieldAdapter = {
  ...text,
  render: (props) => <CappedTextArea {...props} />,
};

const floatingPoint: FieldAdapter = {
  editable: true,
  isSortable: true,
  listAlignment: 'right',
  toForm: numberToForm,
  toApi: numberToApi,
  render: ({ name, label, copy }) => (
    <NumberInput name={name} label={label} mode="decimal" invalidMessage={copy.invalidDecimal} />
  ),
};

/** Types without an editor yet: shown read-only and never sent. */
const notEditable: FieldAdapter = {
  editable: false,
  toForm: identity,
  toApi: () => undefined,
  render: () => null,
};

function datetimeForList(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : formatDateTime(date);
}

function plainForList(value: unknown): string | null {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : null;
}

/**
 * Choices are the field's options. A stored value no longer listed stays as an
 * extra "not allowed" choice until another value is picked (CE-2). A required field
 * shows the empty choice only until a value is picked.
 */
function EnumerationField({
  name,
  label,
  options = [],
  isRequired = false,
  copy,
}: FieldRenderProps) {
  const { formState } = useFormContext();
  const stored: unknown = get(formState.defaultValues, name);
  const current: unknown = useWatch({ name });
  const isStaleValue =
    typeof stored === 'string' && stored !== '' && !options.includes(stored) && current === stored;
  const canBeEmpty = !isRequired || typeof current !== 'string' || current === '';
  const choices = options.map((option) => ({ value: option, label: option }));
  if (isStaleValue) {
    choices.push({ value: stored, label: copy.enumeration.notAllowed(stored) });
  }
  return (
    <SelectInput
      name={name}
      label={label}
      options={choices}
      placeholder={canBeEmpty ? copy.enumeration.emptyChoice : undefined}
    />
  );
}

/** The single map from field type to its input (SPEC: registry, not a switch). */
export const FIELD_REGISTRY: Readonly<Record<string, FieldAdapter>> = {
  [FIELD_TYPE.TEXT]: text,
  [FIELD_TYPE.STRING]: longText,
  [FIELD_TYPE.INTEGER]: {
    editable: true,
    isSortable: true,
    listAlignment: 'right',
    toForm: numberToForm,
    toApi: numberToApi,
    render: ({ name, label, isUnsigned = false, copy }) => (
      <NumberInput
        name={name}
        label={label}
        mode="integer"
        invalidMessage={copy.invalidInteger}
        rules={isUnsigned ? { min: { value: 0, message: copy.negativeInteger } } : {}}
      />
    ),
  },
  [FIELD_TYPE.DECIMAL]: {
    editable: true,
    isSortable: true,
    listAlignment: 'right',
    toForm: numberToForm,
    toApi: textToApi,
    render: ({ name, label, copy }) => (
      <NumberInput name={name} label={label} mode="decimal" invalidMessage={copy.invalidDecimal} />
    ),
  },
  [FIELD_TYPE.BIGINTEGER]: {
    editable: true,
    isSortable: true,
    listAlignment: 'right',
    toForm: numberToForm,
    toApi: textToApi,
    render: ({ name, label, copy }) => (
      <NumberInput name={name} label={label} mode="integer" invalidMessage={copy.invalidInteger} />
    ),
  },
  [FIELD_TYPE.FLOAT]: floatingPoint,
  [FIELD_TYPE.DOUBLE]: floatingPoint,
  [FIELD_TYPE.TIME]: {
    editable: true,
    isSortable: true,
    toForm: textToForm,
    toApi: textToApi,
    render: ({ name, label }) => <TimePicker name={name} label={label} />,
  },
  [FIELD_TYPE.ENUMERATION]: {
    editable: true,
    isSortable: true,
    toForm: textToForm,
    toApi: textToApi,
    render: (props) => <EnumerationField {...props} />,
  },
  [FIELD_TYPE.BOOLEAN]: {
    editable: true,
    isSortable: true,
    formatForList: (value, copy) => (value ? copy.collection.yes : copy.collection.no),
    toForm: booleanToForm,
    toApi: (value) => value === true,
    render: ({ name, label }) => <SwitchInput name={name} label={label} />,
  },
  [FIELD_TYPE.DATE]: {
    editable: true,
    isSortable: true,
    toForm: textToForm,
    toApi: textToApi,
    render: ({ name, label }) => <DatePicker name={name} label={label} />,
  },
  [FIELD_TYPE.DATETIME]: {
    editable: true,
    isSortable: true,
    formatForList: datetimeForList,
    toForm: datetimeToForm,
    toApi: datetimeToApi,
    render: ({ name, label }) => <DateTimePicker name={name} label={label} />,
  },
  [FIELD_TYPE.JSON]: {
    editable: true,
    toForm: jsonToForm,
    toApi: jsonToApi,
    render: (props) => <CappedJsonInput {...props} />,
  },
  [FIELD_TYPE.RICHTEXT]: {
    editable: true,
    toForm: textToForm,
    toApi: textToApi,
    render: (props) => <CappedRichtext {...props} />,
  },
  [FIELD_TYPE.METADATA]: {
    editable: true,
    toForm: jsonToForm,
    toApi: jsonToApi,
    render: (props) => <PageMetadataInput {...props} />,
  },
  [FIELD_TYPE.MEDIA]: {
    editable: true,
    toForm: mediaToForm,
    toApi: mediaToApi,
    render: ({ name, label, allowedKinds }) => (
      <MediaField name={name} label={label} allowedKinds={allowedKinds} />
    ),
  },
};

/** Adapter for a type; unknown types are read-only rather than guessed. */
export function adapterFor(type: string): FieldAdapter {
  return FIELD_REGISTRY[type] ?? notEditable;
}

export function isSortableListType(type: string): boolean {
  return adapterFor(type).isSortable === true;
}

export function listAlignmentOf(type: string): 'left' | 'right' {
  return adapterFor(type).listAlignment ?? 'left';
}

/** Cell text for a list column: empty and masked values are shared by all types. */
export function formatListValue(type: string, value: unknown, copy: ContentCopy): string {
  const listCopy = copy.collection;
  if (value === null || value === undefined || value === '') {
    return listCopy.emptyValue;
  }
  if (value === MASKED_VALUE) return listCopy.protectedValue;
  const format = adapterFor(type).formatForList ?? plainForList;
  return format(value, copy) ?? listCopy.emptyValue;
}
