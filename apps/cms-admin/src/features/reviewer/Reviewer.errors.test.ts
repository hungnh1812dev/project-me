import { API_ERROR_CODES } from '@configs/Http.constants';
import { EN_TEXT } from '@configs/locales/en';
import { AxiosError, type AxiosResponse } from 'axios';

import { isReviewerEntryClosed, reviewerAccessMessageOf } from './Reviewer.errors';

const TEXT = { reviewer: EN_TEXT.reviewer };
const { errors } = EN_TEXT.reviewer.access;

function failure(status: number, errorCode?: string, headers = {}): AxiosError {
  const response = { status, data: { errorCode }, headers } as AxiosResponse;
  return new AxiosError('failed', AxiosError.ERR_BAD_REQUEST, undefined, null, response);
}

describe('reviewerAccessMessageOf', () => {
  it.each([
    [API_ERROR_CODES.HUMAN_CHECK_FAILED, errors.humanCheckFailed],
    [API_ERROR_CODES.HUMAN_CHECK_UNAVAILABLE, errors.humanCheckUnavailable],
    [API_ERROR_CODES.REVIEWER_DISABLED, errors.disabled],
    [API_ERROR_CODES.REVIEWER_FEATURE_OFF, errors.featureOff],
  ])('maps %s', (code, message) => {
    expect(reviewerAccessMessageOf(failure(403, code), TEXT)).toBe(message);
  });

  it('names the wait in minutes, rounded up, for a full house and an address limit', () => {
    const headers = { 'retry-after': '90' };
    expect(
      reviewerAccessMessageOf(
        failure(429, API_ERROR_CODES.REVIEWER_CAPACITY_REACHED, headers),
        TEXT,
      ),
    ).toBe(errors.capacityReachedIn(2));
    expect(
      reviewerAccessMessageOf(failure(429, API_ERROR_CODES.REVIEWER_IP_LIMITED, headers), TEXT),
    ).toBe(errors.ipLimitedIn(2));
  });

  it('gives the plain refusal when Retry-After is missing', () => {
    expect(
      reviewerAccessMessageOf(failure(429, API_ERROR_CODES.REVIEWER_CAPACITY_REACHED), TEXT),
    ).toBe(errors.capacityReached);
    expect(reviewerAccessMessageOf(failure(429, API_ERROR_CODES.REVIEWER_IP_LIMITED), TEXT)).toBe(
      errors.ipLimited,
    );
  });

  it('reads a 400 as an invalid note', () => {
    expect(reviewerAccessMessageOf(failure(400), TEXT)).toBe(errors.invalidNote);
  });

  it('maps no response to the network text and anything else to unexpected', () => {
    const offline = new AxiosError('down', AxiosError.ERR_NETWORK);
    expect(reviewerAccessMessageOf(offline, TEXT)).toBe(errors.network);
    expect(reviewerAccessMessageOf(failure(500), TEXT)).toBe(errors.unexpected);
    expect(reviewerAccessMessageOf(new Error('x'), TEXT)).toBe(errors.unexpected);
  });
});

describe('isReviewerEntryClosed', () => {
  it.each([API_ERROR_CODES.REVIEWER_DISABLED, API_ERROR_CODES.REVIEWER_FEATURE_OFF])(
    'is true for %s',
    (code) => {
      expect(isReviewerEntryClosed(failure(403, code))).toBe(true);
    },
  );

  it.each([
    API_ERROR_CODES.REVIEWER_CAPACITY_REACHED,
    API_ERROR_CODES.REVIEWER_IP_LIMITED,
    API_ERROR_CODES.HUMAN_CHECK_FAILED,
  ])('is false for %s', (code) => {
    expect(isReviewerEntryClosed(failure(429, code))).toBe(false);
  });

  it('is false for a non-HTTP error', () => {
    expect(isReviewerEntryClosed(new Error('boom'))).toBe(false);
  });
});
