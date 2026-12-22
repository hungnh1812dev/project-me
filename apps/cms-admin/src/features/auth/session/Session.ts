import type { Dispatch } from '@reduxjs/toolkit';

import type {
  AuthApi,
  EmailChallengeRequest,
  LoginCredentials,
  LoginOutcome,
  TwoFactorVerification,
} from '../login/Auth.api';
import type { LoginNotice } from '../login/LoginNotice.rules';
import {
  createReviewerIdleTimer,
  isReviewerSessionIdle,
} from '../reviewer-session/ReviewerIdleTimer';
import { isNetworkFailure } from './refresh/Auth.interceptor';
import { createCrossTabRefresh, type CrossTabRefreshOptions } from './refresh/CrossTabRefresh';
import { singleFlight } from './refresh/SingleFlight.rules';
import {
  accessTokenReceived,
  currentUserReplaced,
  reviewerGrantReceived,
  reviewerIdleEnded,
  signedIn,
  signedOut,
  type ReviewerGrant,
  type SessionKind,
} from './store/Auth.slice';

/**
 * The reviewer pass calls the session needs. The reviewer feature sits after
 * auth in the feature order, so `app/` injects its client here.
 */
export interface ReviewerPassPort {
  renewPass(): Promise<ReviewerGrant>;
  leave(): Promise<void>;
}

const REVIEWER_ENDED_NOTICE: LoginNotice = 'reviewer-session-ended';
const REVIEWER_IDLE_NOTICE: LoginNotice = 'reviewer-session-idle';

export interface SessionOptions {
  dispatch: Dispatch;
  authApi: AuthApi;
  getSessionKind: () => SessionKind;
  /** Missing: no reviewer sessions (the account flows alone). */
  getReviewerPass?: () => ReviewerPassPort;
  /** Called whenever the session ends (sign-out or expiry), e.g. to drop cached server data. */
  onSessionEnded?: () => void;
  /** Web Locks + BroadcastChannel; omitted = this tab only. */
  crossTab?: CrossTabRefreshOptions;
}

/**
 * Session lifecycle on top of the auth API and `authSlice`. Every refresh,
 * whether from app start or from the 401 interceptor, goes through one
 * single-flight call, and across tabs through `createCrossTabRefresh`
 * (D9). The refresh cookie rotates on use, so parallel refreshes would
 * look like token reuse and revoke the session.
 */
export function createSession({
  dispatch,
  authApi,
  getSessionKind,
  getReviewerPass,
  onSessionEnded,
  crossTab,
}: SessionOptions) {
  const idleTimer = createReviewerIdleTimer(() => void checkReviewerPass());

  const end = (notice?: LoginNotice) => {
    if (notice === REVIEWER_IDLE_NOTICE) {
      dispatch(reviewerIdleEnded(idleTimer.idleTimeoutSecondsOf()));
    } else {
      dispatch(signedOut(notice));
    }
    idleTimer.disarm();
    onSessionEnded?.();
  };

  const refreshAcrossTabs =
    crossTab === undefined
      ? () => authApi.refresh()
      : createCrossTabRefresh(() => authApi.refresh(), {
          ...crossTab,
          isReviewerSession: () => getSessionKind() === 'reviewer',
        });

  const refreshAccountToken = singleFlight(async () => {
    const token = await refreshAcrossTabs();
    dispatch(accessTokenReceived(token));
    return token;
  });

  /** The reviewer's pass cookie, not `/auth/refresh`, renews a reviewer token. */
  const renewReviewerToken = singleFlight(async () => {
    const pass = getReviewerPass?.();
    if (pass === undefined) throw new Error('No reviewer pass client is wired');
    const grant = await pass.renewPass();
    dispatch(reviewerGrantReceived(grant));
    idleTimer.arm(grant.idleTimeoutSeconds);
    return grant.accessToken;
  });

  /**
   * The idle length passed with no request from this console: the pass tells
   * whether the session still lives (another tab may be using it; the check
   * itself is no activity).
   */
  async function checkReviewerPass(): Promise<void> {
    try {
      await renewReviewerToken();
      idleTimer.restart();
    } catch (error) {
      if (isReviewerSessionIdle(error)) end(REVIEWER_IDLE_NOTICE);
      else if (isNetworkFailure(error)) idleTimer.restart();
      else end(REVIEWER_ENDED_NOTICE);
    }
  }

  /** Renews the token of whichever session is live; concurrent callers share one request. */
  const refreshAccessToken = (): Promise<string> =>
    getSessionKind() === 'reviewer' ? renewReviewerToken() : renewAccountToken();

  const loadUser = async () => {
    dispatch(signedIn(await authApi.me()));
  };

  /** Re-reads /me for a session that is already signed in; the answer of an ended or changed session is dropped by the slice. */
  const refreshCurrentUser = async () => {
    dispatch(currentUserReplaced(await authApi.me()));
  };

  /**
   * One re-read after a renewal (ADM-15), never awaited by the renewal and never
   * retried: a failure keeps the rows already held (a stale hint, not an access).
   */
  const rereadAfterRenewal = singleFlight(async () => {
    try {
      await refreshCurrentUser();
    } catch {
      // The next renewal or a reload reads them again.
    }
  });

  const renewAccountToken = singleFlight(async () => {
    const token = await refreshAccountToken();
    void rereadAfterRenewal();
    return token;
  });

  /** Stores a fresh access token, then loads the user; undone if /me fails. */
  const startWith = async (accessToken: string) => {
    dispatch(accessTokenReceived(accessToken));
    try {
      await loadUser();
    } catch (error) {
      dispatch(signedOut());
      throw error;
    }
  };

  return {
    refreshAccessToken,

    /**
     * Silent restore on app start: the account refresh cookie first, then the
     * reviewer pass. Neither valid: anonymous, with no notice.
     */
    restore: async (): Promise<void> => {
      try {
        await refreshAccountToken();
        await loadUser();
        return;
      } catch {
        // No account session; a reviewer pass may still be valid.
      }
      try {
        await renewReviewerToken();
      } catch (error) {
        if (isReviewerSessionIdle(error)) end(REVIEWER_IDLE_NOTICE);
        else dispatch(signedOut());
      }
    },

    /** A reviewer entry succeeded: the console runs on its short token until the pass ends. */
    startReviewerSession: (grant: ReviewerGrant): void => {
      dispatch(reviewerGrantReceived(grant));
      idleTimer.arm(grant.idleTimeoutSeconds);
    },

    /** A cms-api call went out: the console's idle length starts again. */
    markRequest: (): void => idleTimer.markRequest(),

    /**
     * Login, then /me. A 2FA answer stores nothing: the caller keeps the temp
     * token in memory for `completeTwoFactor`.
     */
    signIn: async (credentials: LoginCredentials): Promise<LoginOutcome> => {
      const outcome = await authApi.login(credentials);
      if (outcome.kind === 'signed-in') await startWith(outcome.accessToken);
      return outcome;
    },

    /** Second login step: the code for a temp token, then /me. */
    completeTwoFactor: async (input: TwoFactorVerification): Promise<void> => {
      await startWith(await authApi.verifyTwoFactor(input));
    },

    sendLoginEmailCode: (input: EmailChallengeRequest): Promise<void> =>
      authApi.sendLoginEmailCode(input),

    /** Re-reads /me into the signed-in user (a settings change, or the caller's own role saved). */
    refreshCurrentUser,

    /** Sets or removes (`null`) the account's avatar; every reader of the current user updates from the answer. */
    setAvatar: async (avatarMediaId: string | null): Promise<void> => {
      dispatch(currentUserReplaced(await authApi.setAvatar(avatarMediaId)));
    },

    /**
     * Revokes the refresh token server-side (a reviewer ends its pass instead,
     * never touching `/auth/logout`); the local session ends either way.
     */
    signOut: async (): Promise<void> => {
      try {
        if (getSessionKind() === 'reviewer') await getReviewerPass?.().leave();
        else await authApi.logout();
      } catch {
        // Nothing to recover: the user asked to leave, so clear locally.
      } finally {
        end();
      }
    },

    /**
     * The session is gone: the interceptor could not renew it, or the server
     * ended it (e.g. password changed, with a notice for the sign-in page). A
     * reviewer whose pass was refused is told on the sign-in page.
     */
    expire: (notice?: LoginNotice): void => {
      end(notice ?? (getSessionKind() === 'reviewer' ? REVIEWER_ENDED_NOTICE : undefined));
    },
  };
}

export type Session = ReturnType<typeof createSession>;
