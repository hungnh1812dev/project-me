import { API_ERROR_CODES, HTTP_STATUS, MS_PER_SECOND } from '@configs/Http.constants';
import { isAxiosError } from 'axios';

/** True for a `401 REVIEWER_SESSION_IDLE` answer: the server ended the reviewer session for inactivity (RV-16). */
export function isReviewerSessionIdle(error: unknown): boolean {
  if (!isAxiosError(error) || error.response?.status !== HTTP_STATUS.UNAUTHORIZED) return false;
  const errorCode = (error.response.data as { errorCode?: unknown } | null)?.errorCode;
  return errorCode === API_ERROR_CODES.REVIEWER_SESSION_IDLE;
}

/**
 * Counts the idle length since the console's last cms-api request, so a
 * reviewer who does nothing is told without a click. It never ends the
 * session itself: when the length has passed it calls `onIdleElapsed`, which
 * asks the server through the pass (another tab may have kept the session
 * alive). A grant without `idleTimeoutSeconds` (an older server) leaves the
 * timer off.
 */
export function createReviewerIdleTimer(onIdleElapsed: () => void) {
  let idleTimeoutSeconds: number | null = null;
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  const stopCountdown = () => {
    clearTimeout(timeoutId);
    timeoutId = undefined;
  };

  const startCountdown = () => {
    stopCountdown();
    if (idleTimeoutSeconds === null) return;
    timeoutId = setTimeout(() => {
      timeoutId = undefined;
      onIdleElapsed();
    }, idleTimeoutSeconds * MS_PER_SECOND);
  };

  return {
    /** A grant arrived: take its idle length and, when no countdown runs, start one. */
    arm(grantedSeconds: number | undefined): void {
      idleTimeoutSeconds =
        grantedSeconds !== undefined && Number.isFinite(grantedSeconds) && grantedSeconds > 0
          ? grantedSeconds
          : null;
      if (idleTimeoutSeconds === null) stopCountdown();
      else if (timeoutId === undefined) startCountdown();
    },

    /** A cms-api request was sent (not the pass renewal): the idle length starts again. */
    markRequest(): void {
      if (idleTimeoutSeconds !== null) startCountdown();
    },

    /** The pass check found the session alive: count a full idle length again. */
    restart: startCountdown,

    /** The idle length last granted, for the sign-in message; null when none. */
    idleTimeoutSecondsOf: (): number | null => idleTimeoutSeconds,

    /** The session ended: no countdown and no length. */
    disarm(): void {
      stopCountdown();
      idleTimeoutSeconds = null;
    },
  };
}

export type ReviewerIdleTimer = ReturnType<typeof createReviewerIdleTimer>;
