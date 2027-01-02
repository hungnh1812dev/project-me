import { LeaveGuardProvider } from '@components/layouts/LeaveGuard';
import type { NavSource } from '@config/NavSections.constants';
import { useReviewerSession } from '@features/auth';
import { ReviewerBanner } from '@features/reviewer/ReviewerBanner';
import { Outlet } from 'react-router';

import { AppNameLink, SideMenu } from './SideMenu';
import { TopBar } from './TopBar';

/** Layout of every signed-in page: side menu from `md` up, top bar with the user menu on every width. */
export function AppShell({ nav }: { nav: NavSource }) {
  const { isReviewer } = useReviewerSession();

  return (
    <LeaveGuardProvider>
      <div className="min-h-dvh bg-background md:flex md:h-dvh">
        <aside className="hidden w-65 shrink-0 flex-col overflow-hidden rounded-panel border border-card bg-sidebar shadow-panel md:sticky md:top-3 md:z-30 md:my-3 md:ml-3 md:flex md:h-[calc(100dvh-1.5rem)]">
          <div className="flex items-center px-4 pt-4 pb-2">
            <AppNameLink />
          </div>
          <SideMenu nav={nav} />
        </aside>
        <div className="min-w-0 flex-1 md:overflow-y-auto">
          <TopBar nav={nav} />
          {isReviewer ? <ReviewerBanner /> : null}
          <main className="mx-auto flex max-w-(--page-max-width) flex-col gap-4 p-4 has-[[data-page-width=form]]:max-w-(--form-page-max-width) lg:gap-6 lg:p-6">
            <Outlet />
          </main>
        </div>
      </div>
    </LeaveGuardProvider>
  );
}
