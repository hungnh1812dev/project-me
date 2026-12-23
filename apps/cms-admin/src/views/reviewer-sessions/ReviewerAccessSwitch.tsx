import { useId, useState } from 'react';
import {
  Button,
  Card,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormAlert,
  Label,
  Switch,
} from '@abyss/form-commons';
import { LoadError } from '@components/PageStates';
import { useScreenText } from '@config/locales';
import { isForbidden, toAccessError, useCallerAccess } from '@features/access';
import { REVIEWER_SETTINGS_SUBJECT } from '@features/reviewer/Reviewer.constants';
import { REVIEWER_QUERY_KEYS, useReviewerEnabledQuery } from '@features/reviewer/Reviewer.queries';
import { useReviewerApi } from '@features/reviewer/ReviewerApi.context';
import { useMutation, useQueryClient } from '@tanstack/react-query';

/** The owner's toggle. Switching off asks first: it ends live sessions. */
export function ReviewerAccessSwitch() {
  const copy = useScreenText('reviewer').reviewer;
  const access = useScreenText('access');
  const api = useReviewerApi();
  const queryClient = useQueryClient();
  const caller = useCallerAccess();
  const enabled = useReviewerEnabledQuery();
  const labelId = useId();
  const [confirmOff, setConfirmOff] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  const canChange = caller.isReady && caller.can(REVIEWER_SETTINGS_SUBJECT, 'update');

  const change = useMutation({
    mutationFn: api.setEnabled,
    onSuccess: async (next) => {
      setConfirmOff(false);
      setFailed(null);
      queryClient.setQueryData(REVIEWER_QUERY_KEYS.enabled, next);
      // Switching off ends sessions, so the log's "Active" column changed.
      await queryClient.invalidateQueries({
        queryKey: REVIEWER_QUERY_KEYS.sessions,
      });
    },
    onError: (cause) => {
      setConfirmOff(false);
      setFailed(isForbidden(cause) ? copy.forbidden : toAccessError(cause, access).message);
    },
  });

  if (enabled.isPending) {
    return <p className="m-0 text-sm text-muted-foreground">{copy.switch.loading}</p>;
  }
  if (enabled.isError) {
    return (
      <LoadError
        message={copy.switch.loadFailed}
        isRetrying={enabled.isFetching}
        onRetry={() => void enabled.refetch()}
      />
    );
  }

  const isOn = enabled.data;
  return (
    <Card asChild padding="compact" className="grid gap-3">
      <section>
        <div className="flex items-start justify-between gap-4">
          <div className="grid gap-1">
            <Label id={labelId} htmlFor={`${labelId}-switch`}>
              {copy.switch.label}
            </Label>
            <p className="m-0 text-sm text-muted-foreground">
              {isOn ? copy.switch.onHint : copy.switch.offHint}
            </p>
          </div>
          <Switch
            id={`${labelId}-switch`}
            checked={isOn}
            disabled={!canChange || change.isPending}
            onCheckedChange={(next) => {
              setFailed(null);
              if (next) change.mutate(true);
              else setConfirmOff(true);
            }}
          />
        </div>
        {failed === null ? null : <FormAlert tone="error">{failed}</FormAlert>}
        <Dialog
          open={confirmOff}
          onOpenChange={(next) => {
            if (!next && !change.isPending) setConfirmOff(false);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{copy.confirmOff.title}</DialogTitle>
              <DialogDescription>{copy.confirmOff.description}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" disabled={change.isPending}>
                  {copy.confirmOff.cancel}
                </Button>
              </DialogClose>
              <Button
                type="button"
                variant="destructive"
                loading={change.isPending}
                onClick={() => change.mutate(false)}
              >
                {copy.confirmOff.submit}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </section>
    </Card>
  );
}
