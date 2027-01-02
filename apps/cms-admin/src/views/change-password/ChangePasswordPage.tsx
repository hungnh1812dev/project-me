import { AuthCard, AuthPageTitle } from '@components/layouts/AuthPageLayout';
import { useScreenText } from '@config/locales';

import { ChangePasswordSection } from './ChangePasswordSection';

/** `/settings/password`: change the password of the signed-in account. */
export function ChangePasswordPage() {
  const { changePassword } = useScreenText('security').security;
  return (
    <AuthCard>
      <AuthPageTitle title={changePassword.pageTitle} description={changePassword.description} />
      <ChangePasswordSection />
    </AuthCard>
  );
}
