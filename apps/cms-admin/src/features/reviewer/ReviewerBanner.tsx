import { Button } from '@abyss/form-commons';
import { ScreenTextBoundary } from '@components/ScreenTextBoundary';
import { COMMON_TEXT, useScreenText } from '@configs/locales';
import { useSession } from '@features/auth';

/**
 * Shown to a reviewer session in the admin console. Informational: the API
 * refuses every write for this role (403) whatever the screen shows.
 * "End review" ends the pass (the session sends `leave`).
 */
function ReviewerBannerContent() {
  const { reviewer } = useScreenText('reviewer');
  const session = useSession();
  return (
    <output className="block border-b border-border bg-info-soft text-info-strong">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 sm:px-6">
        <p className="m-0 text-sm">
          <span className="font-medium">{reviewer.banner.title}.</span> {reviewer.banner.message}
        </p>
        <Button type="button" variant="secondary" size="sm" onClick={() => void session.signOut()}>
          {COMMON_TEXT.session.endReview}
        </Button>
      </div>
    </output>
  );
}

/** Sits in the shell, outside any route, so it waits for its own text and shows nothing meanwhile. */
export function ReviewerBanner() {
  return (
    <ScreenTextBoundary screens={['reviewer']} fallback={null}>
      <ReviewerBannerContent />
    </ScreenTextBoundary>
  );
}
