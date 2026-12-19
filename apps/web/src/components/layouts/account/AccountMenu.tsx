'use client';

import { useRef, useState } from 'react';
import {
  Avatar,
  Button,
  CONTROL_FOCUS_RING_ONLY_CLASSES,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@abyss/form-commons';

import { SiteIcon } from '@/components/SiteIcon';
import { LAST_RESORT_TEXT } from '@/config/fallback/LastResort.constants';
import { WebLoginDialog, type SignInText } from '@/features/auth';
import { useWebSession } from '@/features/session';
import type { HeaderContent } from '@/features/site-header/SiteHeader.graphql';
import { formatText } from '@/lib/text/TextTemplate.rules';

interface AccountMenuProps {
  author: HeaderContent['author'];
  /** Without it the sign-in text did not load: no sign-in button and no dialog. */
  signInText: SignInText | null;
}

/** Header controls: sign in, or the avatar button with the account dropdown (name, email, role, sign out). */
export function AccountMenu({ author, signInText }: AccountMenuProps) {
  const { status, user, signOut } = useWebSession();
  const signInButtonRef = useRef<HTMLButtonElement>(null);
  const [loginOpen, setLoginOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutFailed, setSignOutFailed] = useState(false);

  // Reserves the space while the silent refresh runs, so nothing jumps.
  if (status === 'unknown') {
    return <div aria-hidden="true" className="h-8 w-20" />;
  }

  if (status === 'anonymous' || user === null) {
    if (signInText === null) return null;
    return (
      <div className="flex items-center gap-2">
        <Button
          ref={signInButtonRef}
          size="sm"
          variant="secondary"
          onClick={() => setLoginOpen(true)}
        >
          <SiteIcon name="user" />
          {author?.btnLoginText ?? LAST_RESORT_TEXT.signIn}
        </Button>
        <WebLoginDialog
          open={loginOpen}
          onOpenChange={setLoginOpen}
          returnFocusRef={signInButtonRef}
          text={signInText}
        />
      </div>
    );
  }

  const triggerName = signInText?.signedInAs
    ? formatText(signInText.signedInAs, { name: user.displayName })
    : LAST_RESORT_TEXT.accountMenu;

  return (
    <div className="flex items-center gap-2">
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label={triggerName}
          className={`duration-fast size-9 rounded-full transition-opacity hover:opacity-80 ${CONTROL_FOCUS_RING_ONLY_CLASSES}`}
        >
          <Avatar
            src={user.avatar ? (user.avatar.thumbnailUrl ?? user.avatar.url) : null}
            name={user.displayName}
            email={user.email}
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent className="w-56 p-1.5">
          <DropdownMenuLabel className="grid gap-1 px-3 py-2">
            <span className="text-foreground text-sm font-semibold break-words">
              {user.displayName}
            </span>
            <span className="text-muted-foreground text-xs font-normal break-all">
              {user.email}
            </span>
            <span className="mt-0.5">
              <span className="rounded-control bg-muted text-muted-foreground inline-flex items-center px-2 py-0.5 text-[11px] font-medium tracking-wider uppercase">
                {user.role}
              </span>
            </span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={signingOut}
            aria-busy={signingOut}
            onSelect={() => {
              setSigningOut(true);
              setSignOutFailed(false);
              signOut()
                .catch(() => setSignOutFailed(true))
                .finally(() => setSigningOut(false));
            }}
          >
            {author?.btnLogoutText ?? LAST_RESORT_TEXT.signOut}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {signOutFailed && signInText?.signOutFailed ? (
        <p role="alert" className="text-destructive-strong text-sm">
          {signInText.signOutFailed}
        </p>
      ) : null}
    </div>
  );
}
