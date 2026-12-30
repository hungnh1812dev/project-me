import { lazy, Suspense, useState } from 'react';
import { Button, FormAlert, SelectInput } from '@abyss/form-commons';
import { HUMAN_CHECK_FORMS, resetTurnstile, useTurnstile } from '@abyss/form-commons/human-check';
import { HumanCheckField } from '@components/HumanCheckField';
import { Modal, ModalActions } from '@components/Modal';
import { useScreenText, type ScreenText } from '@config/locales';
import { REVIEWER_NOTE_LIMITS, REVIEWER_VISITOR_ROLES } from '@config/Reviewer.constants';
import { useSession } from '@features/auth/session/Session.context';
import { REVIEWER_NOTE_TOOLS } from '@features/reviewer/Reviewer.constants';
import { isReviewerEntryClosed, reviewerAccessMessageOf } from '@features/reviewer/Reviewer.errors';
import { markReviewerEntryClosed } from '@features/reviewer/Reviewer.queries';
import { useReviewerApi } from '@features/reviewer/ReviewerApi.context';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FormProvider, useForm } from 'react-hook-form';
import { z } from 'zod';

// Tiptap is the heaviest dependency; load it only when the dialog opens.
const RichtextInput = lazy(() =>
  import('@abyss/form-commons/richtext-input').then((module) => ({
    default: module.RichtextInput,
  })),
);

type EntryCopy = ScreenText<'reviewer'>['reviewer']['entry'];

/** Value of the placeholder option: no role chosen yet. */
const NO_VISITOR_ROLE = '';

/** Characters a reader sees, as the API counts them (after sanitising, on the text only). */
function textLengthOf(html: string): number {
  return (new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '').trim().length;
}

const entrySchemaOf = (copy: EntryCopy) =>
  z.object({
    visitorRole: z
      .enum([NO_VISITOR_ROLE, ...REVIEWER_VISITOR_ROLES])
      .refine((role) => role !== NO_VISITOR_ROLE, { message: copy.validation.visitorRoleRequired }),
    note: z.string().superRefine((html, context) => {
      const textLength = textLengthOf(html);
      if (textLength === 0) return;
      if (textLength > REVIEWER_NOTE_LIMITS.TEXT_MAX_LENGTH) {
        context.addIssue({ code: 'custom', message: copy.validation.noteTooLong });
      } else if (html.length > REVIEWER_NOTE_LIMITS.HTML_MAX_LENGTH) {
        context.addIssue({ code: 'custom', message: copy.validation.noteMarkupTooLong });
      }
    }),
  });

type EntryValues = z.input<ReturnType<typeof entrySchemaOf>>;
type ValidEntryValues = z.output<ReturnType<typeof entrySchemaOf>>;

/**
 * "Explore as a reviewer" (RV-2): the visitor's role, an optional note about
 * the visit and the human check of `reviewer-enter`. A started session turns the sign-in page into a
 * redirect, so success needs no navigation here. Entry is not dismissed by an
 * outside click, so a typed note is never lost.
 */
export function ReviewerEntryDialog({
  onClose,
  onCloseAutoFocus,
}: {
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}) {
  const { reviewer } = useScreenText('reviewer');
  const copy = reviewer.entry;
  const reviewerApi = useReviewerApi();
  const session = useSession();
  const queryClient = useQueryClient();
  const turnstileToken = useTurnstile(HUMAN_CHECK_FORMS.REVIEWER_ENTER);
  const [failureMessage, setFailureMessage] = useState<string | null>(null);

  const form = useForm<EntryValues, unknown, ValidEntryValues>({
    resolver: zodResolver(entrySchemaOf(copy)),
    defaultValues: { visitorRole: NO_VISITOR_ROLE, note: '' },
    // Not 'onTouched': a field blurs while the dialog's focus trap settles, which
    // would show "required" on an untouched field before any submit.
    mode: 'onSubmit',
    reValidateMode: 'onChange',
  });

  const enter = useMutation({
    mutationFn: reviewerApi.enter,
    onSettled: () => resetTurnstile(HUMAN_CHECK_FORMS.REVIEWER_ENTER),
    onSuccess: (grant) => session.startReviewerSession(grant),
    onError: (cause) => {
      if (isReviewerEntryClosed(cause)) markReviewerEntryClosed(queryClient);
      setFailureMessage(reviewerAccessMessageOf(cause, { reviewer }));
    },
  });

  const onSubmit = form.handleSubmit((values) => {
    setFailureMessage(null);
    enter.mutate({
      visitorRole: values.visitorRole,
      note: textLengthOf(values.note) === 0 ? '' : values.note,
      turnstileToken,
    });
  });

  return (
    <Modal
      title={copy.title}
      description={copy.description}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      <FormProvider {...form}>
        <form noValidate onSubmit={(event) => void onSubmit(event)} className="grid gap-4">
          {failureMessage === null ? null : <FormAlert tone="error">{failureMessage}</FormAlert>}
          <SelectInput<EntryValues>
            name="visitorRole"
            label={copy.visitorRoleLabel}
            placeholder={copy.visitorRolePlaceholder}
            options={REVIEWER_VISITOR_ROLES.map((role) => ({
              value: role,
              label: reviewer.visitorRoles[role],
            }))}
            required
          />
          <Suspense
            fallback={
              <div
                aria-busy="true"
                aria-live="polite"
                className="max-h-60 min-h-32 animate-pulse rounded-control bg-muted"
              >
                <span className="sr-only">{copy.noteLoading}</span>
              </div>
            }
          >
            <RichtextInput
              name="note"
              label={copy.noteLabel}
              description={copy.noteHint}
              labels={copy.richtext}
              tools={REVIEWER_NOTE_TOOLS}
            />
          </Suspense>
          <HumanCheckField
            formId={HUMAN_CHECK_FORMS.REVIEWER_ENTER}
            text={copy.humanCheck}
            isTokenMissing={false}
          />
          <ModalActions>
            <Button type="button" onClick={onClose}>
              {copy.cancel}
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={enter.isPending}
              disabled={turnstileToken === ''}
            >
              {copy.submit}
            </Button>
          </ModalActions>
        </form>
      </FormProvider>
    </Modal>
  );
}
