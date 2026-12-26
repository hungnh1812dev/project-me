import { useRef, useState } from 'react';
import { Avatar, Button, Card, FormAlert, useToast } from '@abyss/form-commons';
import { REVIEWER_ROLE_SLUG } from '@config/Auth.constants';
import { API_ERROR_CODES } from '@config/Http.constants';
import { useScreenText } from '@config/locales';
import { useCurrentUser, useSession } from '@features/auth';
import { MEDIA_SUBJECT, MediaPickerDialog } from '@features/media';
import { isAxiosError } from 'axios';

const AVATAR_TOAST_KEY = 'profile-avatar';
const AVATAR_PICKER_KINDS = ['image'] as const;

/** `/settings/profile`: the signed-in account's details and its avatar. */
export function ProfilePage() {
  const copy = useScreenText('security').security.profile;
  const user = useCurrentUser();
  const session = useSession();
  const { showToast } = useToast();
  const changeButtonRef = useRef<HTMLButtonElement>(null);
  const [isPicking, setIsPicking] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  if (user === null) return null;

  const canChangeAvatar =
    user.role !== REVIEWER_ROLE_SLUG && user.permissions.includes(`${MEDIA_SUBJECT}:read`);

  const saveAvatar = async (mediaId: string | null) => {
    setIsSaving(true);
    setFailure(null);
    try {
      await session.setAvatar(mediaId);
      showToast({
        tone: 'success',
        title: mediaId === null ? copy.avatar.removed : copy.avatar.changed,
        key: AVATAR_TOAST_KEY,
      });
    } catch (error) {
      const code = isAxiosError(error)
        ? (error.response?.data as { errorCode?: unknown } | undefined)?.errorCode
        : undefined;
      setFailure(
        code === API_ERROR_CODES.AVATAR_NOT_AN_IMAGE ? copy.avatar.notAnImage : copy.avatar.failed,
      );
    } finally {
      setIsSaving(false);
    }
  };

  const rows = [
    { label: copy.name, value: user.displayName },
    { label: copy.email, value: user.email },
    { label: copy.role, value: user.role },
  ];

  return (
    <div data-page-width="form" className="grid gap-6">
      <div className="grid gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{copy.title}</h1>
        <p className="text-sm text-muted-foreground">{copy.description}</p>
      </div>
      <Card className="grid max-w-md gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <Avatar
            className="size-20 text-2xl"
            src={user.avatar?.url ?? null}
            name={user.displayName}
            email={user.email}
          />
          {canChangeAvatar ? (
            <div className="flex flex-wrap gap-2">
              {user.avatar ? (
                <Button
                  variant="secondary"
                  className="text-destructive"
                  loading={isSaving}
                  onClick={() => void saveAvatar(null)}
                >
                  {copy.avatar.remove}
                </Button>
              ) : null}
              <Button
                ref={changeButtonRef}
                variant="secondary"
                disabled={isSaving}
                onClick={() => setIsPicking(true)}
              >
                {copy.avatar.change}
              </Button>
            </div>
          ) : null}
        </div>
        {failure === null ? null : <FormAlert tone="error">{failure}</FormAlert>}
        <dl className="grid gap-4">
          {rows.map((row) => (
            <div key={row.label} className="grid gap-1">
              <dt className="text-sm text-muted-foreground">{row.label}</dt>
              <dd className="text-sm font-medium">{row.value}</dd>
            </div>
          ))}
        </dl>
      </Card>
      {canChangeAvatar ? (
        <MediaPickerDialog
          open={isPicking}
          allowedKinds={AVATAR_PICKER_KINDS}
          onClose={() => {
            setIsPicking(false);
            // The dialog hands focus back to the page after it unmounts; take it after that.
            setTimeout(() => changeButtonRef.current?.focus());
          }}
          onSelect={(file) => {
            setIsPicking(false);
            void saveAvatar(file.id);
          }}
        />
      ) : null}
    </div>
  );
}
