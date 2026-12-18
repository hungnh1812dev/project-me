import { useState } from 'react';
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormAlert,
} from '@abyss/form-commons';
import { API_ERROR_CODES } from '@config/Http.constants';
import { useScreenText } from '@config/locales';
import { toAccessError } from '@features/access/Access.errors';
import type { ApiToken } from '@features/access/api/Access.api';
import { ACCESS_QUERY_KEYS } from '@features/access/api/Access.queries';
import { useAccessApi } from '@features/access/api/AccessApi.context';
import { useMutation, useQueryClient } from '@tanstack/react-query';

export type RevokeOutcome = 'revoked' | 'already-revoked' | 'gone';

/** Confirmation for revoking a token; the button names the token. */
export function RevokeTokenDialog({
  token,
  onClose,
  onDone,
  onCloseAutoFocus,
}: {
  token: ApiToken | null;
  onClose: () => void;
  onDone: (token: ApiToken, outcome: RevokeOutcome) => void;
  onCloseAutoFocus: (event: Event) => void;
}) {
  const access = useScreenText('access');
  const copy = access.access.revokeToken;
  const api = useAccessApi();
  const queryClient = useQueryClient();
  const [alert, setAlert] = useState<string | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ACCESS_QUERY_KEYS.apiTokens });

  const revoke = useMutation({
    mutationFn: (target: ApiToken) => api.revokeApiToken(target.id),
    onSuccess: (_data, target) => {
      void refresh();
      onDone(target, 'revoked');
    },
    onError: (cause, target) => {
      const error = toAccessError(cause, access);
      if (error.errorCode === API_ERROR_CODES.API_TOKEN_REVOKED) {
        void refresh();
        onDone(target, 'already-revoked');
      } else if (error.errorCode === API_ERROR_CODES.API_TOKEN_NOT_FOUND) {
        void refresh();
        onDone(target, 'gone');
      } else {
        setAlert(error.message);
      }
    },
  });

  return (
    <Dialog
      open={token !== null}
      onOpenChange={(next) => {
        if (next || revoke.isPending) return;
        setAlert(null);
        onClose();
      }}
    >
      <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
        {token === null ? null : (
          <>
            <DialogHeader>
              <DialogTitle>{copy.title(token.name)}</DialogTitle>
              <DialogDescription>{copy.description}</DialogDescription>
            </DialogHeader>
            {alert === null ? null : <FormAlert tone="error">{alert}</FormAlert>}
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" disabled={revoke.isPending}>
                  {copy.cancel}
                </Button>
              </DialogClose>
              <Button
                type="button"
                variant="destructive"
                loading={revoke.isPending}
                onClick={() => {
                  setAlert(null);
                  revoke.mutate(token);
                }}
              >
                {copy.submit(token.name)}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
