import { PageHeader } from '@components/PageStates';
import { useScreenText } from '@config/locales';

import { TwoFactorSection } from './TwoFactorSection';

/** `/settings/security`: two-factor of the signed-in account. */
export function SecuritySettingsPage() {
  const { security } = useScreenText('security');
  return (
    <div data-page-width="form" className="grid gap-6">
      <PageHeader title={security.title} description={security.description} />
      <TwoFactorSection />
    </div>
  );
}
