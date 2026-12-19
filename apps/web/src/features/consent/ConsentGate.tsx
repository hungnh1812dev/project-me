'use client';

import { useId } from 'react';
import { usePathname } from 'next/navigation';
import { Button } from '@abyss/form-commons';
import { GoogleTagManager } from '@next/third-parties/google';

import { isCvPagePath } from '@/config/http/Api.endpoints';
import { HTMLParser } from '@/lib/html-parser/HTMLParser';

import type { ModuleConsentText } from './ModuleConsent.graphql';
import { useConsentChoice } from './useConsentChoice';

/** Marks the banner region so other fixed UI (the floating buttons) can stay above it. */
export const CONSENT_BANNER_ATTRIBUTE = 'data-consent-banner';

interface ConsentGateProps {
  tagManagerId: string;
  nonce: string | null;
  text: ModuleConsentText;
}

/**
 * The analytics consent banner and the tag manager. Google loads only
 * after Accept; before a choice and after Reject nothing of Google renders (PS-15).
 */
export function ConsentGate({ tagManagerId, nonce, text }: ConsentGateProps) {
  const { choice, isBannerOpen, accept, reject } = useConsentChoice();
  const messageId = useId();

  return (
    <>
      {choice === 'granted' ? (
        <GoogleTagManager gtmId={tagManagerId} {...(nonce === null ? {} : { nonce })} />
      ) : null}
      {isBannerOpen ? (
        <section
          {...{ [CONSENT_BANNER_ATTRIBUTE]: '' }}
          aria-labelledby={messageId}
          className="border-border bg-card shadow-overlay sm:rounded-surface fixed inset-x-0 bottom-0 z-50 flex flex-col gap-3 border-t p-4 sm:inset-x-auto sm:bottom-4 sm:left-1/2 sm:w-full sm:max-w-xl sm:-translate-x-1/2 sm:border print:hidden"
        >
          <div id={messageId}>
            <HTMLParser
              content={text.message}
              className="text-foreground text-sm [&_a]:underline [&_p+p]:mt-2"
            />
          </div>
          <div className="flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={reject}>
              {text.reject}
            </Button>
            <Button variant="primary" className="flex-1" onClick={accept}>
              {text.accept}
            </Button>
          </div>
        </section>
      ) : null}
    </>
  );
}

/** Reopens the banner from the footer; absent before a choice and on a /cv path (a client move into /cv keeps the root layout). */
export function ConsentSettingsButton({ label }: { label: string }) {
  const { choice, reopen } = useConsentChoice();
  const isCvPage = isCvPagePath(usePathname());
  if (choice === null || isCvPage) return null;
  return (
    <Button
      variant="link"
      size="sm"
      className="text-muted-foreground min-h-11 print:hidden"
      onClick={reopen}
    >
      {label}
    </Button>
  );
}
