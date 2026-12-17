import { retryAfterSecondsOf } from '@apis/client/ApiFailure.errors';
import { API_ERROR_CODES, HTTP_STATUS, RETRY_AFTER_HEADER } from '@configs/Http.constants';
import type { ScreenText } from '@configs/locales';
import { isAxiosError } from 'axios';

const CLOSED_ENTRY_CODES: ReadonlySet<unknown> = new Set([
  API_ERROR_CODES.REVIEWER_DISABLED,
  API_ERROR_CODES.REVIEWER_FEATURE_OFF,
]);

const SECONDS_PER_MINUTE = 60;

function retryAfterMinutesOf(headers: unknown): number | undefined {
  const seconds = retryAfterSecondsOf((headers as Record<string, unknown>)[RETRY_AFTER_HEADER]);
  return seconds === undefined ? undefined : Math.ceil(seconds / SECONDS_PER_MINUTE);
}

/** The text a visitor reads when entering (or keeping) a reviewer session fails. */
export function reviewerAccessMessageOf(error: unknown, text: ScreenText<'reviewer'>): string {
  const { errors } = text.reviewer.access;
  if (!isAxiosError(error)) return errors.unexpected;
  const response = error.response;
  if (response === undefined) return errors.network;
  const errorCode = (response.data as { errorCode?: unknown } | null)?.errorCode;
  const minutes = retryAfterMinutesOf(response.headers);
  switch (errorCode) {
    case API_ERROR_CODES.HUMAN_CHECK_FAILED:
      return errors.humanCheckFailed;
    case API_ERROR_CODES.HUMAN_CHECK_UNAVAILABLE:
      return errors.humanCheckUnavailable;
    case API_ERROR_CODES.REVIEWER_CAPACITY_REACHED:
      return minutes === undefined ? errors.capacityReached : errors.capacityReachedIn(minutes);
    case API_ERROR_CODES.REVIEWER_IP_LIMITED:
      return minutes === undefined ? errors.ipLimited : errors.ipLimitedIn(minutes);
    case API_ERROR_CODES.REVIEWER_DISABLED:
      return errors.disabled;
    case API_ERROR_CODES.REVIEWER_FEATURE_OFF:
      return errors.featureOff;
  }
  return response.status === HTTP_STATUS.BAD_REQUEST ? errors.invalidNote : errors.unexpected;
}

/** An entry refused because reviewer access is closed or off (not a full house, limit or check). */
export function isReviewerEntryClosed(error: unknown): boolean {
  if (!isAxiosError(error)) return false;
  const errorCode = (error.response?.data as { errorCode?: unknown } | null)?.errorCode;
  return CLOSED_ENTRY_CODES.has(errorCode);
}
