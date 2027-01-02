import type { ReactNode, Ref } from 'react';
import { Card, CONTROL_FOCUS_RING_ONLY_CLASSES } from '@abyss/form-commons';
import { APP_ICON_PATHS } from '@config/App.routes';
import { COMMON_TEXT } from '@config/locales';

const ICON_SIZE_PX = 40;

/** One centred panel with the app icon, for the sign-in and password forms (ADM-18). */
export function AuthCard({ children }: { children: ReactNode }) {
  return (
    <Card className="mx-auto grid w-full max-w-sm grid-cols-[minmax(0,1fr)] gap-6 rounded-panel! sm:p-8">
      <div className="flex items-center gap-3">
        <img
          src={APP_ICON_PATHS.ICON}
          alt=""
          width={ICON_SIZE_PX}
          height={ICON_SIZE_PX}
          className="size-10"
        />
        <p className="m-0 text-sm font-medium">{COMMON_TEXT.app.name}</p>
      </div>
      {children}
    </Card>
  );
}

/** Full-page frame of a signed-out page (sign in, reset, set, owner setup) around its card. */
export function AuthPageLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh content-center px-4 py-12">
      <main>
        <AuthCard>{children}</AuthCard>
      </main>
    </div>
  );
}

/** Title and description of an `AuthCard` page; `headingRef` lets a new step take focus. */
export function AuthPageTitle({
  title,
  description,
  headingRef,
}: {
  title: ReactNode;
  description: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  return (
    <div className="grid gap-1">
      <h1
        ref={headingRef}
        tabIndex={headingRef === undefined ? undefined : -1}
        className={`m-0 rounded-item text-xl leading-6.5 font-medium ${CONTROL_FOCUS_RING_ONLY_CLASSES}`}
      >
        {title}
      </h1>
      <p className="m-0 text-sm text-muted-foreground">{description}</p>
    </div>
  );
}
