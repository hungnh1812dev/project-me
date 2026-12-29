import { buttonVariants } from '@abyss/form-commons';

import { MediaImage } from '@/features/about-me';
import { HTMLParser } from '@/lib/html-parser/HTMLParser';

import type { HeroView } from '../PageAboutMe.graphql';

const LINK_CLASS =
  'text-primary focus-visible:ring-ring rounded-item inline-flex min-h-11 items-center text-base font-semibold underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none';
const INTRODUCTION_CLASS = 'text-muted-foreground max-w-prose text-lg [&_a]:underline [&_p+p]:mt-3';

/** The first screen: name, headline, introduction, one button to the projects, contact links and the portrait (AM-3). */
export function HeroSection({ hero }: { hero: HeroView }) {
  const { portrait, projectsButton, contactLinks } = hero;
  return (
    <section
      className={`grid items-center gap-10 pt-4 ${portrait !== null ? 'lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-16' : ''}`}
    >
      <div className="flex flex-col items-start gap-6">
        {hero.name !== null ? (
          <h1 className="font-display text-5xl leading-[0.95] font-extrabold tracking-tight text-balance sm:text-6xl lg:text-7xl">
            {hero.name}
          </h1>
        ) : null}
        {hero.headline !== null ? (
          <p className="font-display max-w-[30ch] text-xl leading-snug font-semibold text-balance sm:text-2xl">
            {hero.headline}
          </p>
        ) : null}
        <HTMLParser content={hero.introduction} className={INTRODUCTION_CLASS} />
        {projectsButton !== null ? (
          <a
            href={projectsButton.href}
            className={buttonVariants({ variant: 'primary', size: 'lg' })}
          >
            {projectsButton.label}
          </a>
        ) : null}
        {contactLinks.length > 0 ? (
          <ul
            {...(hero.contactLabel !== null ? { 'aria-label': hero.contactLabel } : {})}
            className="flex flex-wrap gap-x-6"
          >
            {contactLinks.map((link) => (
              <li key={`${link.label}|${link.url}`}>
                <a
                  href={link.url}
                  className={LINK_CLASS}
                  {...(link.isExternal ? { rel: 'noopener noreferrer' } : {})}
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      {portrait !== null ? (
        <div className="bg-muted rounded-surface aspect-[4/5] w-full max-w-84 overflow-hidden">
          <MediaImage media={portrait} className="block size-full object-cover" />
        </div>
      ) : null}
    </section>
  );
}
