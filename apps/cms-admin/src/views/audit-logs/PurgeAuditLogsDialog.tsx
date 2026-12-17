import { useRef, useState } from 'react';
import { Button, DateTimePicker, FormAlert, useToast } from '@abyss/form-commons';
import { apiFailureOf, apiIssuesOf } from '@apis/client/ApiFailure.errors';
import { Modal, ModalActions } from '@components/Modal';
import { APP_ROUTES } from '@configs/App.routes';
import { HTTP_STATUS } from '@configs/Http.constants';
import { useScreenText } from '@configs/locales';
import { useAuditLogRangeCount, usePurgeAuditLogs } from '@features/audit-logs/AuditLogs.queries';
import { useCurrentUser, useEmailCode } from '@features/auth';
import { ConfirmWithCodeForm, useSecurityApi } from '@features/security';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { Link } from 'react-router';

const PURGE_TOAST_KEY = 'audit-logs-purged';
const MS_PER_MINUTE = 60_000;
/** Length of `YYYY-MM-DDTHH:mm`, the value of a `datetime-local` input. */
const LOCAL_MINUTE_LENGTH = 16;
const RANGE_FIELDS = ['from', 'to'] as const;

interface RangeValues {
  from: string;
  to: string;
}

/** The local `YYYY-MM-DDTHH:mm` of an instant, seconds dropped. */
function localMinuteOf(instant: Date): string {
  const shifted = new Date(instant.getTime() - instant.getTimezoneOffset() * MS_PER_MINUTE);
  return shifted.toISOString().slice(0, LOCAL_MINUTE_LENGTH);
}

/**
 * SA-6 owner purge: the range (the oldest event to the current minute), how
 * many events it holds, then password and 2FA code. Mount to open, unmount to
 * close: the password and code never outlive the dialog.
 */
export function PurgeAuditLogsDialog({
  oldestAt,
  onClose,
  onCloseAutoFocus,
}: {
  oldestAt: string;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}) {
  const copy = useScreenText('auditLogs').auditLogs.purge;
  const security = useSecurityApi();
  const user = useCurrentUser();
  const { showToast } = useToast();
  const purge = usePurgeAuditLogs();
  const method = user?.twoFactorEnabled ? user.twoFactorMethod : null;
  const emailCode = useEmailCode(security.sendEmailCode, method === 'email');
  const [isTwoFactorOff, setIsTwoFactorOff] = useState(false);
  const wasPurged = useRef(false);
  const [defaultRange] = useState<RangeValues>(() => ({
    from: localMinuteOf(new Date(oldestAt)),
    to: localMinuteOf(new Date()),
  }));
  const rangeForm = useForm<RangeValues>({ defaultValues: defaultRange });
  const range = useWatch({ control: rangeForm.control }) as RangeValues;
  const count = useAuditLogRangeCount(range);
  const total = count.data ?? null;

  /** A 400 names the field; it is marked and nothing is deleted. */
  const markRangeIssues = (error: unknown): boolean => {
    const failure = apiFailureOf(error);
    if (failure.kind !== 'http' || failure.status !== HTTP_STATUS.BAD_REQUEST) return false;
    const fields = apiIssuesOf(error).flatMap(({ path }) =>
      RANGE_FIELDS.filter((field) => field === path[0]),
    );
    for (const field of fields) {
      rangeForm.setError(field, { message: copy.rangeInvalid[field] });
    }
    return fields.length > 0;
  };

  const submit = async ({ password, code }: { password: string; code: string }) => {
    const values = rangeForm.getValues();
    const missing = RANGE_FIELDS.filter((field) => Number.isNaN(new Date(values[field]).getTime()));
    for (const field of missing) {
      rangeForm.setError(field, { message: copy.rangeInvalid[field] });
    }
    if (missing.length > 0) return;
    try {
      const { deletedCount } = await purge.mutateAsync({
        from: new Date(values.from).toISOString(),
        to: new Date(values.to).toISOString(),
        password,
        code,
      });
      wasPurged.current = true;
      showToast({ tone: 'success', title: copy.done(deletedCount), key: PURGE_TOAST_KEY });
    } catch (error) {
      if (!markRangeIssues(error)) throw error;
    }
  };

  return (
    <Modal
      title={copy.title}
      description={copy.description}
      onClose={onClose}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      {method === null || isTwoFactorOff ? (
        <div className="grid gap-4">
          <FormAlert tone="info">{copy.twoFactorOff}</FormAlert>
          <ModalActions>
            <Button type="button" onClick={onClose}>
              {copy.close}
            </Button>
            <Button asChild variant="primary">
              <Link to={APP_ROUTES.SECURITY_SETTINGS}>{copy.openSecurity}</Link>
            </Button>
          </ModalActions>
        </div>
      ) : (
        <ConfirmWithCodeForm
          method={method}
          submit={submit}
          submitLabel={copy.submit(total)}
          submitVariant="destructive"
          cancelLabel={copy.cancel}
          onCancel={onClose}
          onDone={() => (wasPurged.current ? onClose() : undefined)}
          onStateChanged={() => setIsTwoFactorOff(true)}
          {...(method === 'email' ? { emailCode } : {})}
        >
          <FormProvider {...rangeForm}>
            <div className="grid gap-3 sm:grid-cols-2">
              <DateTimePicker<RangeValues> name="from" label={copy.from} max={range.to} />
              <DateTimePicker<RangeValues> name="to" label={copy.to} min={range.from} />
            </div>
          </FormProvider>
          <output className="m-0 block text-sm font-medium">
            {count.isError
              ? copy.countFailed
              : total === null
                ? copy.countLoading
                : copy.count(total)}
          </output>
          {method === 'email' && emailCode.sentCount > 0 ? (
            <p className="text-sm text-muted-foreground">{copy.emailCodeSent}</p>
          ) : null}
        </ConfirmWithCodeForm>
      )}
    </Modal>
  );
}
