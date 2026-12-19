import { useCallback, useState } from 'react';
import {
  Button,
  CheckboxInput,
  FormAlert,
  TextInput,
  type FormAlertTone,
} from '@abyss/form-commons';
import { HUMAN_CHECK_FORMS, resetTurnstile, useTurnstile } from '@abyss/form-commons/human-check';
import { HumanCheckField } from '@components/HumanCheckField';
import { AuthPageLayout } from '@components/layouts/AuthPageLayout';
import { useRestoreFocus } from '@components/useRestoreFocus';
import { APP_ROUTES } from '@config/App.routes';
import { useScreenText, type ScreenText } from '@config/locales';
import type { TwoFactorChallenge } from '@features/auth/login/Auth.api';
import { toLoginError, type LoginError } from '@features/auth/login/Login.errors';
import {
  idleMinutesOf,
  loginEmailOf,
  loginNoticeOf,
  type LoginNotice,
} from '@features/auth/login/LoginNotice.rules';
import type { LoginLocationState } from '@features/auth/session/ProtectedRoute';
import { useSession } from '@features/auth/session/Session.context';
import { SessionLoading } from '@features/auth/session/SessionLoading';
import {
  selectEndNotice,
  selectEndNoticeIdleSeconds,
  selectSessionStatus,
} from '@features/auth/session/store/Auth.slice';
import { useAuthSelector } from '@features/auth/session/store/useAuthSelector';
import { useSetupStatus } from '@features/auth/setup/useSetupStatus';
import { useReviewerAccessQuery } from '@features/reviewer/Reviewer.queries';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { FormProvider, useForm } from 'react-hook-form';
import { Link, Navigate, useLocation } from 'react-router';
import { z } from 'zod';

import { ReviewerEntryDialog } from './ReviewerEntryDialog';
import { TwoFactorModal } from './TwoFactorModal';

type LoginCopy = ScreenText<'login'>['login'];

const loginSchemaOf = (copy: LoginCopy) =>
  z.object({
    email: z
      .string()
      .trim()
      .min(1, copy.validation.emailRequired)
      .pipe(z.email(copy.validation.emailInvalid)),
    password: z.string().min(1, copy.validation.passwordRequired),
    rememberMe: z.boolean(),
  });

type LoginValues = z.input<ReturnType<typeof loginSchemaOf>>;

const ALERT_TONE: Record<LoginError['kind'], string> = {
  'invalid-credentials': 'bg-destructive-soft text-destructive-strong',
  'rate-limited': 'bg-warning-soft text-warning-strong',
  'human-check-failed': 'bg-destructive-soft text-destructive-strong',
  'human-check-unavailable': 'bg-warning-soft text-warning-strong',
  network: 'bg-warning-soft text-warning-strong',
  unexpected: 'bg-destructive-soft text-destructive-strong',
};

const noticeCopyOf = (
  copy: LoginCopy,
  idleMinutes: number | undefined,
): Record<LoginNotice, string> => ({
  'password-reset': copy.notices.passwordReset,
  'password-set': copy.notices.passwordSet,
  'password-changed': copy.notices.passwordChanged,
  'owner-created': copy.notices.ownerCreated,
  'setup-complete': copy.notices.setupComplete,
  'reviewer-session-ended': copy.notices.reviewerSessionEnded,
  'reviewer-session-idle': copy.notices.reviewerSessionIdle(idleMinutes),
});

const NOTICE_TONE: Record<LoginNotice, FormAlertTone> = {
  'password-reset': 'success',
  'password-set': 'success',
  'password-changed': 'success',
  'owner-created': 'success',
  'setup-complete': 'info',
  'reviewer-session-ended': 'info',
  'reviewer-session-idle': 'info',
};

/** Only same-app paths, so router state can never redirect off-site. */
function returnPathOf(state: unknown): string {
  const from = (state as LoginLocationState | null)?.from;
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//')
    ? from
    : APP_ROUTES.HOME;
}

export function LoginPage() {
  const text = useScreenText('login');
  const reviewerText = useScreenText('reviewer').reviewer;
  const copy = text.login;
  const status = useAuthSelector(selectSessionStatus);
  const endNotice = useAuthSelector(selectEndNotice);
  const endNoticeIdleSeconds = useAuthSelector(selectEndNoticeIdleSeconds);
  const location = useLocation();
  const session = useSession();
  // A failed status call shows nothing extra: setup is never the default.
  const isSetupOpen = useSetupStatus().data?.open === true;
  const isReviewerEntryOpen = useReviewerAccessQuery().isOpen;
  const [isReviewerDialogShown, setIsReviewerDialogShown] = useState(false);
  const reviewerOpener = useRestoreFocus();
  const turnstileToken = useTurnstile(HUMAN_CHECK_FORMS.LOGIN);
  const [isTokenMissing, setIsTokenMissing] = useState(false);
  const [error, setError] = useState<LoginError | null>(null);
  const [challenge, setChallenge] = useState<TwoFactorChallenge | null>(null);
  const [challengeExpired, setChallengeExpired] = useState(false);

  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchemaOf(copy)),
    defaultValues: { email: loginEmailOf(location.state), password: '', rememberMe: false },
    mode: 'onTouched',
  });

  const signIn = useMutation({
    mutationFn: session.signIn,
    onSettled: () => resetTurnstile(HUMAN_CHECK_FORMS.LOGIN),
    onSuccess: (outcome) => {
      // A signed-in outcome re-renders into <Navigate> below.
      if (outcome.kind === 'two-factor-required') {
        form.resetField('password');
        setChallenge({
          tempToken: outcome.tempToken,
          methods: outcome.methods,
        });
      }
    },
    onError: (cause) => {
      setError(toLoginError(cause, text));
      form.resetField('password');
      form.resetField('rememberMe');
      form.setFocus('password');
    },
  });

  const closeChallenge = useCallback(() => {
    setChallenge(null);
    form.resetField('rememberMe');
    form.setFocus('password');
  }, [form]);
  const expireChallenge = useCallback(() => {
    setChallengeExpired(true);
    closeChallenge();
  }, [closeChallenge]);

  if (status === 'unknown') return <SessionLoading />;
  if (status === 'authenticated') {
    return <Navigate to={returnPathOf(location.state)} replace />;
  }

  // Hidden once the user tries to sign in, so it never sits next to an error.
  const notice = signIn.isIdle
    ? (loginNoticeOf(location.state) ?? endNotice ?? undefined)
    : undefined;

  const onSubmit = form.handleSubmit((values) => {
    setError(null);
    setChallengeExpired(false);
    if (turnstileToken === '') {
      setIsTokenMissing(true);
      resetTurnstile(HUMAN_CHECK_FORMS.LOGIN);
      return;
    }
    setIsTokenMissing(false);
    signIn.mutate({
      email: values.email.trim(),
      password: values.password,
      rememberMe: values.rememberMe,
      turnstileToken,
    });
  });

  return (
    <AuthPageLayout>
      <h1 className="mt-6 text-2xl font-semibold tracking-tight">{copy.title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{copy.description}</p>
      {isSetupOpen ? (
        <div className="mt-6 grid gap-3">
          <FormAlert tone="info">{copy.setupPrompt.message}</FormAlert>
          <div>
            <Button asChild variant="secondary">
              <Link to={APP_ROUTES.SETUP}>{copy.setupPrompt.action}</Link>
            </Button>
          </div>
        </div>
      ) : null}
      <FormProvider {...form}>
        <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-6 grid gap-4">
          {notice !== undefined ? (
            <FormAlert tone={NOTICE_TONE[notice]}>
              {noticeCopyOf(copy, idleMinutesOf(endNoticeIdleSeconds))[notice]}
            </FormAlert>
          ) : null}
          {challengeExpired ? <FormAlert tone="info">{copy.twoFactor.expired}</FormAlert> : null}
          {error !== null ? (
            <p role="alert" className={`rounded-md px-3 py-2 text-sm ${ALERT_TONE[error.kind]}`}>
              {error.message}
            </p>
          ) : null}
          <TextInput<LoginValues>
            name="email"
            label={copy.emailLabel}
            type="email"
            autoComplete="username"
            inputMode="email"
            spellCheck={false}
            required
          />
          <TextInput<LoginValues>
            name="password"
            label={copy.passwordLabel}
            type="password"
            autoComplete="current-password"
            required
          />
          <CheckboxInput<LoginValues>
            name="rememberMe"
            label={copy.rememberMe}
            description={copy.rememberMeHint}
          />
          <HumanCheckField
            formId={HUMAN_CHECK_FORMS.LOGIN}
            text={copy.humanCheck}
            isTokenMissing={isTokenMissing && turnstileToken === ''}
          />
          <Button
            type="submit"
            variant="primary"
            className="mt-2 w-full"
            loading={signIn.isPending}
          >
            {copy.submit}
          </Button>
        </form>
      </FormProvider>
      <p className="mt-4">
        <Button asChild variant="link" className="h-auto px-0">
          <Link to={APP_ROUTES.RESET_PASSWORD}>{copy.forgotPassword}</Link>
        </Button>
      </p>
      {isReviewerEntryOpen ? (
        <div className="mt-6 border-t border-border pt-6">
          <Button
            type="button"
            variant="secondary"
            className="w-full"
            onClick={(event) => {
              reviewerOpener.rememberOpener(event.currentTarget);
              setIsReviewerDialogShown(true);
            }}
          >
            {reviewerText.entry.open}
          </Button>
        </div>
      ) : null}
      {isReviewerDialogShown ? (
        <ReviewerEntryDialog
          onClose={() => setIsReviewerDialogShown(false)}
          onCloseAutoFocus={reviewerOpener.restoreFocus}
        />
      ) : null}
      {challenge !== null ? (
        <TwoFactorModal
          challenge={challenge}
          onCancel={closeChallenge}
          onExpired={expireChallenge}
        />
      ) : null}
    </AuthPageLayout>
  );
}
