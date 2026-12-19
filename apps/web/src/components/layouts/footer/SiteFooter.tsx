import type { ReactNode } from 'react';

import { SiteIcon } from '@/components/SiteIcon';
import { LAST_RESORT_TEXT } from '@/config/fallback/LastResort.constants';
import { shownFooterLinks } from '@/features/site-footer/Footer.graphql';
import { loadFooter } from '@/features/site-footer/Footer.server';
import { chooseHeaderIconSrc, loadSiteHeader } from '@/features/site-header/SiteHeader.server';
import { HTMLParser } from '@/lib/html-parser/HTMLParser';
import { formatText } from '@/lib/text/TextTemplate.rules';

import { SiteBrand } from '../header/SiteBrand';

const LINK_CLASS =
  'focus-visible:ring-ring rounded-item text-muted-foreground hover:text-foreground inline-flex min-h-11 items-center gap-2 text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none motion-reduce:transition-none';

const DESCRIPTION_CLASS =
  'text-muted-foreground max-w-prose text-sm [&_a]:underline [&_p+p]:mt-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5';

const readCurrentYear = () => new Date().getFullYear();

const LINKS_TITLE_CLASS = 'font-display text-foreground mb-2 text-sm font-semibold';

export interface SiteFooterProps {
  /** On a CV page the links title is a plain label, so the CV keeps its own heading outline (ATS reading order). */
  isCvPage?: boolean;
  /** Shown at the right of the bottom line, opposite the copyright (for example the consent settings button). */
  bottomLineEnd?: ReactNode;
}

/** Brand, description, shown links and copyright; each part the footer text lacks is left out. */
export async function SiteFooter({ isCvPage = false, bottomLineEnd }: SiteFooterProps = {}) {
  const [footerText, siteHeader] = await Promise.all([loadFooter(), loadSiteHeader()]);
  const appName = siteHeader?.header.appName ?? LAST_RESORT_TEXT.appName;
  const iconSrc = chooseHeaderIconSrc(siteHeader);
  const links = shownFooterLinks(footerText);
  const description = footerText?.description?.trim();
  const linksTitle = footerText?.linksTitle?.trim();
  const copyright = footerText?.copyright?.trim();
  return (
    <footer className="border-border bg-card border-t print:hidden">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="grid gap-8 md:grid-cols-12">
          <div className="flex flex-col items-start gap-3 md:col-span-8">
            <SiteBrand appName={appName} iconSrc={iconSrc} />
            {description ? (
              <HTMLParser content={description} className={DESCRIPTION_CLASS} />
            ) : null}
          </div>
          {links.length > 0 ? (
            <div className="md:col-span-4">
              {linksTitle ? (
                isCvPage ? (
                  <p className={LINKS_TITLE_CLASS}>{linksTitle}</p>
                ) : (
                  <h2 className={LINKS_TITLE_CLASS}>{linksTitle}</h2>
                )
              ) : null}
              <ul>
                {links.map((link) => (
                  <li key={`${link.label}|${link.url}`}>
                    <a
                      href={link.url}
                      className={LINK_CLASS}
                      {...(link.isExternal ? { rel: 'noopener noreferrer' } : {})}
                    >
                      <SiteIcon name={link.isMail ? 'envelope' : 'link'} className="size-4" />
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
        {copyright || bottomLineEnd ? (
          <div className="border-border mt-8 flex flex-col gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
            {copyright ? (
              <p className="text-muted-foreground text-xs">
                {formatText(copyright, { year: readCurrentYear() })}
              </p>
            ) : null}
            {bottomLineEnd ? <div className="sm:ml-auto">{bottomLineEnd}</div> : null}
          </div>
        ) : null}
      </div>
    </footer>
  );
}
