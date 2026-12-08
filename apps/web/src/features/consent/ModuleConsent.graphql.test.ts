import { describeContentQueryContract } from '@/apis/server/graphql/ContentQuery.fixture';
import { MOCK_VIEW } from '@/apis/server/graphql/mocks/MockView';
import { MODULE_CONSENT_MOCK } from '@/apis/server/graphql/mocks/ModuleConsent.mock';

import { isCompleteConsentText, MODULE_CONSENT_QUERY } from './ModuleConsent.graphql';

describeContentQueryContract({
  query: MODULE_CONSENT_QUERY,
  mockKey: 'module-consent',
  mockView: MOCK_VIEW,
});

describe('ModuleConsent query', () => {
  it('aliases moduleConsent as consentText and selects the four texts', () => {
    expect(MODULE_CONSENT_QUERY).toContain('consentText: moduleConsent');
    for (const field of ['message', 'accept', 'reject', 'settings']) {
      expect(MODULE_CONSENT_QUERY).toContain(field);
    }
  });
});

describe('isCompleteConsentText', () => {
  it('accepts the mock text', () => {
    expect(isCompleteConsentText(MODULE_CONSENT_MOCK.consentText)).toBe(true);
  });

  it.each(['message', 'accept', 'reject', 'settings'])('rejects an empty %s', (field) => {
    expect(isCompleteConsentText({ ...MODULE_CONSENT_MOCK.consentText, [field]: ' ' })).toBe(false);
  });

  it('rejects a missing field, a null and a non-object', () => {
    expect(isCompleteConsentText({ message: 'm', accept: 'a', reject: 'r' })).toBe(false);
    expect(isCompleteConsentText({ ...MODULE_CONSENT_MOCK.consentText, accept: null })).toBe(false);
    expect(isCompleteConsentText(null)).toBe(false);
    expect(isCompleteConsentText('text')).toBe(false);
  });
});
