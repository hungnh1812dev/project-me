import { PageHeader } from '@components/PageStates';
import { useScreenText } from '@config/locales';

import { ChangePasswordSection } from './ChangePasswordSection';

/** `/settings/password`: change the password of the signed-in account. */
export function ChangePasswordPage() {
  const { security } = useScreenText('security');
  return (
    <div data-page-width="form" className="grid gap-6">
      <PageHeader title={security.changePassword.pageTitle} />
      <ChangePasswordSection />
    </div>
  );
}
