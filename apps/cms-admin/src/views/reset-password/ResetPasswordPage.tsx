import { useState } from 'react';
import { Button, FormAlert, TextInput } from '@abyss/form-commons';
import { HUMAN_CHECK_FORMS, resetTurnstile, useTurnstile } from '@abyss/form-commons/human-check';
import { HumanCheckField } from '@components/HumanCheckField';
import { AuthPageLayout } from '@components/layouts/AuthPageLayout';
import { COMMON_TEXT } from '@config/locales';
import { BackToSignIn } from '@features/auth/login/BackToSignIn';
import { toPasswordError, type PasswordError } from '@features/auth/password/Password.errors';
import { ALERT_TONE_BY_ERROR, emailField } from '@features/auth/password/Password.form';
import { usePasswordApi } from '@features/auth/password/PasswordApi.context';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { FormProvider, useForm } from 'react-hook-form';
import { z } from 'zod';

import { ChoosePasswordStep } from './ChoosePasswordStep';

const requestSchema = z.object({ email: emailField });
type RequestValues = z.input<typeof requestSchema>;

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
