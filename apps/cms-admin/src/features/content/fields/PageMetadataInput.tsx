import { useEffect, useId, useState, type ReactNode } from 'react';
import {
  CONTROL_FOCUS_RING_ONLY_CLASSES,
  SwitchInput,
  TextAreaInput,
  TextInput,
} from '@abyss/form-commons';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { get, useFormContext, useFormState, useWatch } from 'react-hook-form';

import { PAGE_METADATA_LIMITS } from '../Content.constants';
import type { FieldRenderProps } from './Field.registry';
import {
  pageMetadataCanonicalProblem,
  pageMetadataImageAddressProblem,
  pageMetadataLengthOf,
  pageMetadataTextProblem,
  type PageMetadataProblem,
} from './FieldValues.rules';

type PageMetadataCopy = FieldRenderProps['copy']['pageMetadata'];

const SERVER_ERROR_TYPE = 'server';

/** The hint under an input, with the count of its characters against its cap. */
function HintWithCount({
  name,
  maxLength,
  hint,
  copy,
}: {
  name: string;
  maxLength: number;
  hint: string;
  copy: PageMetadataCopy;
}) {
  const value: unknown = useWatch({ name });
  const count = typeof value === 'string' ? pageMetadataLengthOf(value) : 0;
  return (
    <>
      {hint}{' '}
      <span className="whitespace-nowrap tabular-nums">
        {count} / {maxLength} {copy.charactersUnit}
      </span>
    </>
  );
}

/**
 * The inputs of a `metadata` field (CE-24): one closed group while the field holds no value, fixed
 * inputs that check what cms-api checks (CM-18), never a JSON editor.
 */
export function PageMetadataInput({ name, label, copy }: FieldRenderProps) {
  const text = copy.pageMetadata;
  const headingId = useId();
  const bodyId = useId();
  const { formState, clearErrors, trigger, watch, getFieldState } = useFormContext();
  // The default values are already the form's inputs (`toForm`), so they are read as they are.
  const storedInputs: unknown = get(formState.defaultValues, name);
  const [wasOpened, setWasOpened] = useState(
    typeof storedInputs === 'object' &&
      storedInputs !== null &&
      Object.values(storedInputs).some((input) => input !== '' && input !== false),
  );
  const { errors } = useFormState({ name });
  const groupError: unknown = get(errors, name);
  const serverMessage =
    typeof groupError === 'object' &&
    groupError !== null &&
    'type' in groupError &&
    groupError.type === SERVER_ERROR_TYPE &&
    'message' in groupError &&
    typeof groupError.message === 'string'
      ? groupError.message
      : undefined;
  const isOpen = wasOpened || groupError !== undefined;

  useEffect(() => {
    // An edit makes the refusal the API gave for the earlier value stale.
    const subscription = watch(() => {
      if (getFieldState(name).error?.type === SERVER_ERROR_TYPE) clearErrors(name);
    });
    return () => subscription.unsubscribe();
  }, [name, watch, getFieldState, clearErrors]);

  const problemText = (problem: PageMetadataProblem | null, maxLength: number): string | true => {
    if (problem === null) return true;
    return problem === 'tooLong' ? text.problems.tooLong(maxLength) : text.problems[problem];
  };
  const textRules = (maxLength: number) => ({
    validate: (value: unknown) =>
      problemText(
        pageMetadataTextProblem(typeof value === 'string' ? value : '', maxLength),
        maxLength,
      ),
  });
  const addressRules = (problemOf: (value: string) => PageMetadataProblem | null) => ({
    validate: (value: unknown) =>
      problemText(
        problemOf(typeof value === 'string' ? value : ''),
        PAGE_METADATA_LIMITS.addressMaxLength,
      ),
  });
  const counted = (key: string, maxLength: number, hint: string): ReactNode => (
    <HintWithCount name={`${name}.${key}`} maxLength={maxLength} hint={hint} copy={text} />
  );

  return (
    <section
      aria-labelledby={headingId}
      className="grid gap-3 rounded-item border border-border p-4"
    >
      <h3 id={headingId} className="m-0 text-base leading-6 font-medium">
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={bodyId}
          onClick={() => setWasOpened(!isOpen)}
          className={`duration-fast flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-control border-0 bg-transparent p-1 text-left text-base font-medium text-foreground transition-colors hover:bg-accent active:bg-accent-pressed ${CONTROL_FOCUS_RING_ONLY_CLASSES}`}
        >
          {isOpen ? (
            <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
          ) : (
            <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
          )}
          <span className="truncate">{label}</span>
        </button>
      </h3>
      {serverMessage === undefined ? null : (
        <p role="alert" className="m-0 text-sm text-destructive-strong">
          {serverMessage}
        </p>
      )}
      <div id={bodyId} hidden={!isOpen} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextInput
          name={`${name}.title`}
          onBlur={() => void trigger(`${name}.title`)}
          label={text.title}
          description={counted('title', PAGE_METADATA_LIMITS.titleMaxLength, text.titleHint)}
          rules={textRules(PAGE_METADATA_LIMITS.titleMaxLength)}
        />
        <TextInput
          name={`${name}.shareTitle`}
          onBlur={() => void trigger(`${name}.shareTitle`)}
          label={text.shareTitle}
          description={counted(
            'shareTitle',
            PAGE_METADATA_LIMITS.titleMaxLength,
            text.shareTitleHint,
          )}
          rules={textRules(PAGE_METADATA_LIMITS.titleMaxLength)}
        />
        <TextAreaInput
          name={`${name}.description`}
          onBlur={() => void trigger(`${name}.description`)}
          label={text.description}
          description={counted(
            'description',
            PAGE_METADATA_LIMITS.descriptionMaxLength,
            text.descriptionHint,
          )}
          rows={3}
          rules={textRules(PAGE_METADATA_LIMITS.descriptionMaxLength)}
        />
        <TextAreaInput
          name={`${name}.shareDescription`}
          onBlur={() => void trigger(`${name}.shareDescription`)}
          label={text.shareDescription}
          description={counted(
            'shareDescription',
            PAGE_METADATA_LIMITS.descriptionMaxLength,
            text.shareDescriptionHint,
          )}
          rows={3}
          rules={textRules(PAGE_METADATA_LIMITS.descriptionMaxLength)}
        />
        <TextInput
          name={`${name}.imageUrl`}
          onBlur={() => void trigger(`${name}.imageUrl`)}
          label={text.imageUrl}
          description={counted(
            'imageUrl',
            PAGE_METADATA_LIMITS.addressMaxLength,
            text.imageUrlHint,
          )}
          rules={addressRules(pageMetadataImageAddressProblem)}
        />
        <TextInput
          name={`${name}.imageAlt`}
          onBlur={() => void trigger(`${name}.imageAlt`)}
          label={text.imageAlt}
          description={counted(
            'imageAlt',
            PAGE_METADATA_LIMITS.imageAltMaxLength,
            text.imageAltHint,
          )}
          rules={textRules(PAGE_METADATA_LIMITS.imageAltMaxLength)}
        />
        <TextInput
          name={`${name}.canonical`}
          onBlur={() => void trigger(`${name}.canonical`)}
          label={text.canonical}
          description={counted(
            'canonical',
            PAGE_METADATA_LIMITS.addressMaxLength,
            text.canonicalHint,
          )}
          rules={addressRules(pageMetadataCanonicalProblem)}
          fieldClassName="sm:col-span-2"
        />
        <SwitchInput
          name={`${name}.isHiddenFromSearch`}
          label={text.hideFromSearch}
          description={text.hideFromSearchHint}
          fieldClassName="sm:col-span-2"
        />
      </div>
    </section>
  );
}
