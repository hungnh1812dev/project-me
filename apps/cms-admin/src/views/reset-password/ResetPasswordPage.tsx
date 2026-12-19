import { useEffect, useRef, useState } from 'react';
import { Button, CONTROL_FOCUS_RING_ONLY_CLASSES, FormAlert, TextInput } from '@abyss/form-commons';
import { HUMAN_CHECK_FORMS, resetTurnstile, useTurnstile } from '@abyss/form-commons/human-check';
import { HumanCheckField } from '@components/HumanCheckField';
import { AuthPageLayout } from '@components/layouts/AuthPageLayout';
import { APP_ROUTES } from '@config/App.routes';
import { OTP_CODE_LENGTH } from '@config/Auth.constants';
import { COMMON_TEXT } from '@config/locales';
import { BackToSignIn } from '@features/auth/login/BackToSignIn';
import type { LoginNoticeState } from '@features/auth/login/LoginNotice.rules';
import { toPasswordError, type PasswordError } from '@features/auth/password/Password.errors';
import {
  ALERT_TONE_BY_ERROR,
  codeField,
  emailField,
  newPasswordShape,
  optionalTotpField,
  PASSWORDS_MATCH_ISSUE,
  passwordsMatch,
} from '@features/auth/password/Password.form';
import { usePasswordApi } from '@features/auth/password/PasswordApi.context';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { FormProvider, useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { z } from 'zod';

const requestSchema = z.object({ email: emailField });
type RequestValues = z.input<typeof requestSchema>;

const resetSchema = z
  .object({ code: codeField, totpCode: optionalTotpField, ...newPasswordShape })
  .refine(passwordsMatch, PASSWORDS_MATCH_ISSUE);
type ResetValues = z.input<typeof resetSchema>;

/**
 * Forgotten password: ask for a code by email, then enter it with the
 * new password. The first step never says whether the email has an account.
 */
export function ResetPasswordPage() {
  const [email, setEmail] = useState<string | null>(null);

  return (
    <AuthPageLayout>
      {email === null ? (
        <RequestCodeStep onSent={setEmail} />
      ) : (
        <ChoosePasswordStep email={email} onChangeEmail={() => setEmail(null)} />
      )}
    </AuthPageLayout>
  );
}

function RequestCodeStep({ onSent }: { onSent: (email: string) => void }) {
  const passwords = usePasswordApi();
  const [error, setError] = useState<PasswordError | null>(null);
  const turnstileToken = useTurnstile(HUMAN_CHECK_FORMS.PASSWORD_RESET);
  const [isTokenMissing, setIsTokenMissing] = useState(false);
  const form = useForm<RequestValues>({
    resolver: zodResolver(requestSchema),
    defaultValues: { email: '' },
    mode: 'onTouched',
  });
  const requestCode = useMutation({
    mutationFn: passwords.requestCode,
    onSettled: () => resetTurnstile(HUMAN_CHECK_FORMS.PASSWORD_RESET),
    onSuccess: (_data, { email }) => onSent(email),
    onError: (cause) => setError(toPasswordError(cause)),
  });

  const onSubmit = form.handleSubmit((values) => {
    setError(null);
    if (turnstileToken === '') {
      setIsTokenMissing(true);
      resetTurnstile(HUMAN_CHECK_FORMS.PASSWORD_RESET);
      return;
    }
    setIsTokenMissing(false);
    requestCode.mutate({ email: values.email.trim(), turnstileToken });
  });

  return (
    <>
      <h1 className="mt-6 text-2xl font-semibold tracking-tight">
        {COMMON_TEXT.password.reset.requestTitle}
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {COMMON_TEXT.password.reset.requestDescription}
      </p>
      <FormProvider {...form}>
        <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-6 grid gap-4">
          {error !== null ? (
            <FormAlert tone={ALERT_TONE_BY_ERROR[error.kind]}>{error.message}</FormAlert>
          ) : null}
          <TextInput<RequestValues>
            name="email"
            label={COMMON_TEXT.password.emailLabel}
            type="email"
            autoComplete="username"
            inputMode="email"
            spellCheck={false}
            required
          />
          <HumanCheckField
            formId={HUMAN_CHECK_FORMS.PASSWORD_RESET}
            text={COMMON_TEXT.password.humanCheck}
            isTokenMissing={isTokenMissing && turnstileToken === ''}
          />
          <Button
            type="submit"
            variant="primary"
            className="mt-2 w-full"
            loading={requestCode.isPending}
          >
            {COMMON_TEXT.password.reset.sendCode}
          </Button>
        </form>
      </FormProvider>
      <BackToSignIn />
    </>
  );
}

function ChoosePasswordStep({
  email,
  onChangeEmail,
}: {
  email: string;
  onChangeEmail: () => void;
}) {
  const passwords = usePasswordApi();
  const navigate = useNavigate();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [error, setError] = useState<PasswordError | null>(null);
  const [resent, setResent] = useState(false);
  const [totpRequired, setTotpRequired] = useState(false);
  const turnstileToken = useTurnstile(HUMAN_CHECK_FORMS.PASSWORD_RESET);
  const [isTokenMissing, setIsTokenMissing] = useState(false);

  const form = useForm<ResetValues>({
    resolver: zodResolver(resetSchema),
    defaultValues: {
      code: '',
      newPassword: '',
      confirmPassword: '',
      totpCode: '',
    },
    mode: 'onTouched',
  });

  // New step: move focus to its heading so screen readers announce it.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  useEffect(() => {
    if (totpRequired) form.setFocus('totpCode');
  }, [totpRequired, form]);

  const reset = useMutation({
    mutationFn: passwords.reset,
    onSettled: () => resetTurnstile(HUMAN_CHECK_FORMS.PASSWORD_RESET),
    onSuccess: () => {
      const state: LoginNoticeState = { notice: 'password-reset' };
      void navigate(APP_ROUTES.LOGIN, { replace: true, state });
    },
    onError: (cause) => {
      const mapped = toPasswordError(cause);
      setResent(false);
      if (mapped.kind === 'totp-required') setTotpRequired(true);
      if (mapped.kind === 'invalid-code') form.setFocus('code');
      setError(mapped);
    },
  });

  const resend = useMutation({
    mutationFn: passwords.requestCode,
    onSettled: () => resetTurnstile(HUMAN_CHECK_FORMS.PASSWORD_RESET),
    onSuccess: () => {
      setError(null);
      setResent(true);
      form.resetField('code');
      form.setFocus('code');
    },
    onError: (cause) => {
      setResent(false);
      setError(toPasswordError(cause));
    },
  });

  const sendNewCode = () => {
    if (turnstileToken === '') {
      setIsTokenMissing(true);
      resetTurnstile(HUMAN_CHECK_FORMS.PASSWORD_RESET);
      return;
    }
    setIsTokenMissing(false);
    resend.mutate({ email, turnstileToken });
  };

  const onSubmit = form.handleSubmit((values) => {
    const totpCode = values.totpCode.trim();
    if (totpRequired && totpCode === '') {
      form.setError(
        'totpCode',
        { message: COMMON_TEXT.password.validation.totpInvalid },
        { shouldFocus: true },
      );
      return;
    }
    setError(null);
    if (turnstileToken === '') {
      setIsTokenMissing(true);
      resetTurnstile(HUMAN_CHECK_FORMS.PASSWORD_RESET);
      return;
    }
    setIsTokenMissing(false);
    reset.mutate({
      email,
      code: values.code.trim(),
      newPassword: values.newPassword,
      ...(totpRequired ? { totpCode } : {}),
      turnstileToken,
    });
  });

  return (
    <>
      <h1
        ref={headingRef}
        tabIndex={-1}
        className={`mt-6 text-2xl font-semibold tracking-tight ${CONTROL_FOCUS_RING_ONLY_CLASSES}`}
      >
        {COMMON_TEXT.password.reset.title}
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {resent
          ? COMMON_TEXT.password.codeResent(email)
          : COMMON_TEXT.password.reset.codeSent(email)}
      </p>
      <FormProvider {...form}>
        <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-6 grid gap-4">
          {error !== null ? (
            <FormAlert tone={ALERT_TONE_BY_ERROR[error.kind]}>{error.message}</FormAlert>
          ) : null}
          {/* Hidden username field so password managers file the new password. */}
          <input
            type="email"
            name="username"
            autoComplete="username"
            value={email}
            readOnly
            hidden
          />
          <TextInput<ResetValues>
            name="code"
            label={COMMON_TEXT.password.codeLabel}
            description={COMMON_TEXT.password.codeHint}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={OTP_CODE_LENGTH}
            spellCheck={false}
            className="tracking-widest tabular-nums"
            required
          />
          <TextInput<ResetValues>
            name="newPassword"
            label={COMMON_TEXT.password.newPasswordLabel}
            description={COMMON_TEXT.password.newPasswordHint}
            type="password"
            autoComplete="new-password"
            required
          />
          <TextInput<ResetValues>
            name="confirmPassword"
            label={COMMON_TEXT.password.confirmPasswordLabel}
            type="password"
            autoComplete="new-password"
            required
          />
          {totpRequired ? (
            <TextInput<ResetValues>
              name="totpCode"
              label={COMMON_TEXT.password.totpLabel}
              description={COMMON_TEXT.password.totpHint}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={OTP_CODE_LENGTH}
              spellCheck={false}
              className="tracking-widest tabular-nums"
              required
            />
          ) : null}
          <HumanCheckField
            formId={HUMAN_CHECK_FORMS.PASSWORD_RESET}
            text={COMMON_TEXT.password.humanCheck}
            isTokenMissing={isTokenMissing && turnstileToken === ''}
          />
          <Button type="submit" variant="primary" className="mt-2 w-full" loading={reset.isPending}>
            {COMMON_TEXT.password.reset.submit}
          </Button>
        </form>
      </FormProvider>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button
          variant="link"
          className="h-auto px-0"
          loading={resend.isPending}
          onClick={() => sendNewCode()}
        >
          {COMMON_TEXT.password.resendCode}
        </Button>
        <Button variant="link" className="h-auto px-0" onClick={onChangeEmail}>
          {COMMON_TEXT.password.reset.otherEmail}
        </Button>
      </div>
      <BackToSignIn />
    </>
  );
}
