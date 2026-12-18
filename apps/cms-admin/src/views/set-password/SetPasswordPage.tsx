import { useState } from 'react';
import { Button, FormAlert, TextInput } from '@abyss/form-commons';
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
  PASSWORDS_MATCH_ISSUE,
  passwordsMatch,
} from '@features/auth/password/Password.form';
import { usePasswordApi } from '@features/auth/password/PasswordApi.context';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { FormProvider, useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { z } from 'zod';

const setSchema = z
  .object({ email: emailField, code: codeField, ...newPasswordShape })
  .refine(passwordsMatch, PASSWORDS_MATCH_ISSUE);
type SetValues = z.input<typeof setSchema>;

/**
 * Invitation: the invited person enters the emailed code and chooses
 * a password; the account becomes active. A fresh code can be requested
 * here, since one lasts only a few minutes; that request is human-checked
 * (D25) with the password-reset form id, the set itself is not.
 */
export function SetPasswordPage() {
  const passwords = usePasswordApi();
  const navigate = useNavigate();
  const [error, setError] = useState<PasswordError | null>(null);
  const [resentTo, setResentTo] = useState<string | null>(null);
  const turnstileToken = useTurnstile(HUMAN_CHECK_FORMS.PASSWORD_RESET);
  const [isTokenMissing, setIsTokenMissing] = useState(false);

  const form = useForm<SetValues>({
    resolver: zodResolver(setSchema),
    defaultValues: {
      email: '',
      code: '',
      newPassword: '',
      confirmPassword: '',
    },
    mode: 'onTouched',
  });

  const setPassword = useMutation({
    mutationFn: passwords.setPassword,
    onSuccess: () => {
      const state: LoginNoticeState = { notice: 'password-set' };
      void navigate(APP_ROUTES.LOGIN, { replace: true, state });
    },
    onError: (cause) => {
      const mapped = toPasswordError(cause);
      setResentTo(null);
      if (mapped.kind === 'invalid-code') form.setFocus('code');
      setError(mapped);
    },
  });

  const resend = useMutation({
    mutationFn: passwords.requestCode,
    onSettled: () => resetTurnstile(HUMAN_CHECK_FORMS.PASSWORD_RESET),
    onSuccess: (_data, { email }) => {
      setError(null);
      setResentTo(email);
      form.resetField('code');
      form.setFocus('code');
    },
    onError: (cause) => {
      setResentTo(null);
      setError(toPasswordError(cause));
    },
  });

  const onResend = async () => {
    const emailOk = await form.trigger('email', { shouldFocus: true });
    // An invalid email shows its inline error and takes focus.
    if (!emailOk) return;
    if (turnstileToken === '') {
      setIsTokenMissing(true);
      resetTurnstile(HUMAN_CHECK_FORMS.PASSWORD_RESET);
      return;
    }
    setIsTokenMissing(false);
    resend.mutate({ email: form.getValues('email').trim(), turnstileToken });
  };

  const onSubmit = form.handleSubmit((values) => {
    setError(null);
    setPassword.mutate({
      email: values.email.trim(),
      code: values.code.trim(),
      newPassword: values.newPassword,
    });
  });

  return (
    <AuthPageLayout>
      <h1 className="mt-6 text-2xl font-semibold tracking-tight">
        {COMMON_TEXT.password.set.title}
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">{COMMON_TEXT.password.set.description}</p>
      <FormProvider {...form}>
        <form noValidate onSubmit={(event) => void onSubmit(event)} className="mt-6 grid gap-4">
          {error !== null ? (
            <FormAlert tone={ALERT_TONE_BY_ERROR[error.kind]}>{error.message}</FormAlert>
          ) : null}
          {resentTo !== null ? (
            <FormAlert tone="info">{COMMON_TEXT.password.codeResent(resentTo)}</FormAlert>
          ) : null}
          <TextInput<SetValues>
            name="email"
            label={COMMON_TEXT.password.emailLabel}
            type="email"
            autoComplete="username"
            inputMode="email"
            spellCheck={false}
            required
          />
          <TextInput<SetValues>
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
          <TextInput<SetValues>
            name="newPassword"
            label={COMMON_TEXT.password.newPasswordLabel}
            description={COMMON_TEXT.password.newPasswordHint}
            type="password"
            autoComplete="new-password"
            required
          />
          <TextInput<SetValues>
            name="confirmPassword"
            label={COMMON_TEXT.password.confirmPasswordLabel}
            type="password"
            autoComplete="new-password"
            required
          />
          <Button
            type="submit"
            variant="primary"
            className="mt-2 w-full"
            loading={setPassword.isPending}
          >
            {COMMON_TEXT.password.set.submit}
          </Button>
        </form>
      </FormProvider>
      <div className="mt-4 grid gap-3">
        <HumanCheckField
          formId={HUMAN_CHECK_FORMS.PASSWORD_RESET}
          text={COMMON_TEXT.password.humanCheck}
          isTokenMissing={isTokenMissing && turnstileToken === ''}
        />
        <Button
          variant="link"
          className="h-auto px-0"
          loading={resend.isPending}
          onClick={() => void onResend()}
        >
          {COMMON_TEXT.password.resendCode}
        </Button>
      </div>
      <BackToSignIn />
    </AuthPageLayout>
  );
}
