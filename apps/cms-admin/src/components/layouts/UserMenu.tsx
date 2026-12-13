import { useState } from 'react';
import {
  Avatar,
  CONTROL_FOCUS_RING_ONLY_CLASSES,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@abyss/form-commons';
import { APP_ROUTES } from '@configs/App.routes';
import { COMMON_TEXT } from '@configs/locales';
import { useCurrentUser, useReviewerSession, useSession } from '@features/auth';
import { Link } from 'react-router';

import { useConfirmLeave, useGuardedLinkClick } from './LeaveGuard';

const ACCOUNT_LINKS = [
  { path: APP_ROUTES.PROFILE, label: COMMON_TEXT.session.profileLink },
  { path: APP_ROUTES.CHANGE_PASSWORD, label: COMMON_TEXT.session.changePasswordLink },
  { path: APP_ROUTES.SECURITY_SETTINGS, label: COMMON_TEXT.session.securityLink },
] as const;

/** A reviewer has no account: the menu holds only "End review". */
function ReviewerMenu() {
  const session = useSession();
  const [isEnding, setIsEnding] = useState(false);
  const { session: text } = COMMON_TEXT;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={text.reviewerMenu}
        className={`duration-fast size-9 rounded-full transition-opacity hover:opacity-80 ${CONTROL_FOCUS_RING_ONLY_CLASSES}`}
      >
        <Avatar name={text.reviewerLabel} />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-56 p-1.5">
        <DropdownMenuLabel className="px-3 py-2 text-sm font-semibold text-foreground">
          {text.reviewerLabel}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={isEnding}
          aria-busy={isEnding}
          onSelect={() => {
            setIsEnding(true);
            void session.signOut();
          }}
        >
          {text.endReview}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Avatar button at the top right that opens the account menu (Profile, Change password, Security settings, Sign out); a reviewer gets "End review" only. */
export function UserMenu() {
  const { isReviewer } = useReviewerSession();
  return isReviewer ? <ReviewerMenu /> : <AccountMenu />;
}

function AccountMenu() {
  const user = useCurrentUser();
  const session = useSession();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const confirmLeave = useConfirmLeave();
  const handleLinkClick = useGuardedLinkClick();
  if (!user) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={COMMON_TEXT.session.accountMenu(user.displayName)}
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
          <span className="text-sm font-semibold text-foreground">{user.displayName}</span>
          <span className="text-xs font-normal text-muted-foreground">{user.email}</span>
          <div className="mt-0.5">
            <span className="inline-flex items-center rounded-control bg-muted px-2 py-0.5 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
              {user.role}
            </span>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {ACCOUNT_LINKS.map((link) => (
          <DropdownMenuItem key={link.path} asChild>
            <Link to={link.path} onClick={(event) => handleLinkClick(event, link.path)}>
              {link.label}
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={isSigningOut}
          aria-busy={isSigningOut}
          onSelect={() => {
            void confirmLeave().then((isConfirmed) => {
              if (!isConfirmed) return;
              setIsSigningOut(true);
              // The session ends either way; this component then unmounts.
              void session.signOut();
            });
          }}
        >
          {COMMON_TEXT.session.signOut}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
