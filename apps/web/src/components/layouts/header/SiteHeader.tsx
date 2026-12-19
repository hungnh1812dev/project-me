import { LAST_RESORT_TEXT } from '@/config/fallback/LastResort.constants';
import { loadSignInText } from '@/features/auth/sign-in/SignIn.server';
import { chooseHeaderIconSrc, loadSiteHeader } from '@/features/site-header/SiteHeader.server';
import { ThemeButton } from '@/features/site-theme/ThemeButton';

import { AccountMenu } from '../account/AccountMenu';
import { MobileNavDrawer } from './MobileNavDrawer';
import { SITE_HOME_LINK_ID, SiteBrand } from './SiteBrand';
import { SiteNav } from './SiteNav';

/** Brand left, nav centred from `md` (the two side groups share the free width equally), theme button and account menu right (a drawer below `md`). With no header text loaded it holds only the brand. */
export async function SiteHeader() {
  const [siteHeader, signInText] = await Promise.all([loadSiteHeader(), loadSignInText()]);
  const appName = siteHeader?.header.appName ?? LAST_RESORT_TEXT.appName;
  const iconSrc = chooseHeaderIconSrc(siteHeader);
  return (
    <header className="border-border bg-card supports-[backdrop-filter]:bg-header reduced-transparency:bg-card reduced-transparency:backdrop-blur-none sticky top-0 z-40 border-b supports-[backdrop-filter]:backdrop-blur-md print:hidden">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex min-w-0 flex-1">
          <SiteBrand appName={appName} iconSrc={iconSrc} id={SITE_HOME_LINK_ID} />
        </div>
        {siteHeader === null ? null : (
          <nav className="hidden md:flex">
            <SiteNav navs={siteHeader.header.navs} />
          </nav>
        )}
        <div className="flex shrink-0 items-center justify-end gap-2 md:flex-1">
          <ThemeButton />
          {siteHeader === null ? null : (
            <>
              <AccountMenu author={siteHeader.header.author} signInText={signInText} />
              <div className="md:hidden">
                <MobileNavDrawer navs={siteHeader.header.navs ?? []} appName={appName} />
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
