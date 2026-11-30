import Link from 'next/link';

import { LAST_RESORT_TEXT } from '@/configs/LastResort.constants';
import { loadSignInText } from '@/features/auth/SignIn.server';
import { chooseHeaderIconSrc, loadSiteHeader } from '@/features/site-header/SiteHeader.server';

import { AccountMenu } from './AccountMenu';
import { MobileNavDrawer } from './MobileNavDrawer';
import { SiteNav } from './SiteNav';

const HEADER_ICON_SIZE_PX = 28;

/** Brand, nav (a drawer below `md`) and account menu. With no header text loaded it holds only the brand. */
export async function SiteHeader() {
  const [siteHeader, signInText] = await Promise.all([loadSiteHeader(), loadSignInText()]);
  const appName = siteHeader?.header.appName ?? LAST_RESORT_TEXT.appName;
  const iconSrc = chooseHeaderIconSrc(siteHeader);
  return (
    <header className="border-border bg-card sticky top-0 z-40 border-b print:hidden">
      <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="flex min-w-0 items-center gap-2.5 text-sm font-semibold">
          {/* eslint-disable-next-line @next/next/no-img-element -- Cloudinary origin is allowed by the CSP; next/image would need a loader */}
          <img
            src={iconSrc}
            alt=""
            width={HEADER_ICON_SIZE_PX}
            height={HEADER_ICON_SIZE_PX}
            className="rounded-control size-7 shrink-0"
          />
          <span className="min-w-0 truncate">{appName}</span>
        </Link>
        {siteHeader === null ? null : (
          <nav className="flex shrink-0 items-center gap-4">
            <div className="hidden md:flex">
              <SiteNav navs={siteHeader.header.navs} />
            </div>
            <AccountMenu author={siteHeader.header.author} signInText={signInText} />
            <div className="md:hidden">
              <MobileNavDrawer navs={siteHeader.header.navs ?? []} appName={appName} />
            </div>
          </nav>
        )}
      </div>
    </header>
  );
}
