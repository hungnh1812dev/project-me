import { Fragment } from 'react';

import { DrawSteps } from '@/components/motion/DrawSteps';
import { RevealGroup } from '@/components/motion/Reveal';
import { SiteIcon } from '@/components/SiteIcon';
import { ABOUT_ME_PAGE_PATHS } from '@/config/http/Api.endpoints';
import { MediaImage, safeLinkOf, type AboutMeMedia } from '@/features/about-me';
import { HTMLParser } from '@/lib/html-parser/HTMLParser';
import { hasText } from '@/lib/text/TextTemplate.rules';

import type { PageProjectPersonalContent } from '../PageAboutMe.graphql';

export interface PersonalProjectStepView {
  componentUid: string;
  title: string | null;
  description: string | null;
  image: AboutMeMedia | null;
}

export interface PersonalProjectHighlightView {
  componentUid: string;
  title: string | null;
  description: string | null;
}

export interface PersonalProjectView {
  title: string | null;
  description: string | null;
  pageLink: { label: string; href: string } | null;
  repositoryLink: { label: string; href: string } | null;
  steps: PersonalProjectStepView[];
  highlights: PersonalProjectHighlightView[];
}

/**
 * The personal project band, or `null` when the type is not published or holds no title, text, step or
 * highlight (AM-5, AM-9). A link needs its label; the repository link also needs a safe address.
 */
export function personalProjectOf(
  content: PageProjectPersonalContent | null | undefined,
): PersonalProjectView | null {
  if (content === null || content === undefined) return null;
  const steps = (content.steps ?? [])
    .map((step) => ({
      componentUid: step.componentUid,
      title: hasText(step.title) ? step.title : null,
      description: hasText(step.description) ? step.description : null,
      image: step.image !== null && hasText(step.image.url) ? step.image : null,
    }))
    .filter((step) => step.title !== null || step.description !== null || step.image !== null);
  const highlights = (content.highlights ?? [])
    .map((highlight) => ({
      componentUid: highlight.componentUid,
      title: hasText(highlight.title) ? highlight.title : null,
      description: hasText(highlight.description) ? highlight.description : null,
    }))
    .filter((highlight) => highlight.title !== null || highlight.description !== null);
  const title = hasText(content.cardTitle) ? content.cardTitle : null;
  const description = hasText(content.cardDescription) ? content.cardDescription : null;
  if (title === null && description === null && steps.length === 0 && highlights.length === 0) {
    return null;
  }
  const repositoryAddress = safeLinkOf(content.repositoryLink);
  return {
    title,
    description,
    pageLink: hasText(content.pageButton)
      ? { label: content.pageButton, href: ABOUT_ME_PAGE_PATHS.PERSONAL }
      : null,
    repositoryLink:
      repositoryAddress !== null && hasText(content.repositoryLabel)
        ? { label: content.repositoryLabel, href: repositoryAddress }
        : null,
    steps,
    highlights,
  };
}

const TITLE_ID = 'personal-project-title';
const FOCUS_CLASS =
  'focus-visible:ring-band-foreground focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-band focus-visible:outline-none';
const LINK_BASE_CLASS = `rounded-control inline-flex min-h-12 items-center justify-center px-5 text-base font-semibold ${FOCUS_CLASS}`;
const PAGE_LINK_CLASS = `${LINK_BASE_CLASS} bg-band-foreground text-band hover:bg-band-muted`;
const REPOSITORY_LINK_CLASS = `${LINK_BASE_CLASS} border-band-edge text-band-foreground border hover:bg-band-foreground/10`;
const DESCRIPTION_CLASS = 'text-band-muted max-w-prose text-lg [&_a]:underline [&_p+p]:mt-3';
const FIRST_STEP_NUMBER = 1;

function Step({ step, number }: { step: PersonalProjectStepView; number: number }) {
  return (
    <li className="flex min-w-0 flex-1 flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h3 className="font-display text-xl leading-tight font-bold">
          <span aria-hidden="true">{number}. </span>
          {step.title}
        </h3>
        {step.description !== null ? (
          <p className="text-band-muted text-base leading-relaxed">{step.description}</p>
        ) : null}
      </div>
      {step.image !== null ? (
        <div className="rounded-item bg-card overflow-hidden">
          <MediaImage media={step.image} className="block h-auto w-full" />
        </div>
      ) : null}
    </li>
  );
}

/** The personal project as a full-width navy band: title, text, two links, numbered steps with arrows, and highlights (AM-5). */
export function PersonalProjectSection({
  personalProject,
}: {
  personalProject: PersonalProjectView;
}) {
  const { title, description, pageLink, repositoryLink, steps, highlights } = personalProject;
  const hasHead =
    title !== null || description !== null || pageLink !== null || repositoryLink !== null;
  return (
    <section
      {...(title !== null ? { 'aria-labelledby': TITLE_ID } : {})}
      className="bg-band text-band-foreground relative left-1/2 w-screen -translate-x-1/2"
    >
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-14 px-4 py-16 sm:px-6 sm:py-20">
        {hasHead ? (
          <RevealGroup className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-10">
            {title !== null ? (
              <h2
                id={TITLE_ID}
                className="font-display text-3xl leading-tight font-extrabold tracking-tight text-balance sm:text-4xl lg:text-5xl"
              >
                {title}
              </h2>
            ) : null}
            <div className="flex flex-col items-start gap-5 lg:col-start-2">
              <HTMLParser content={description} className={DESCRIPTION_CLASS} />
              {pageLink !== null || repositoryLink !== null ? (
                <div className="flex flex-wrap gap-3">
                  {pageLink !== null ? (
                    <a href={pageLink.href} className={PAGE_LINK_CLASS}>
                      {pageLink.label}
                    </a>
                  ) : null}
                  {repositoryLink !== null ? (
                    <a
                      href={repositoryLink.href}
                      rel="noopener noreferrer"
                      className={REPOSITORY_LINK_CLASS}
                    >
                      {repositoryLink.label}
                    </a>
                  ) : null}
                </div>
              ) : null}
            </div>
          </RevealGroup>
        ) : null}
        {steps.length > 0 ? (
          <DrawSteps as="ol" className="flex flex-col items-stretch gap-4 lg:flex-row">
            {steps.map((step, index) => (
              <Fragment key={step.componentUid}>
                {index > 0 ? (
                  <li
                    aria-hidden="true"
                    className="text-band-arrow flex shrink-0 items-center justify-center"
                  >
                    <SiteIcon name="arrowUp" className="size-8 rotate-180 lg:rotate-90" />
                  </li>
                ) : null}
                <Step step={step} number={index + FIRST_STEP_NUMBER} />
              </Fragment>
            ))}
          </DrawSteps>
        ) : null}
        {highlights.length > 0 ? (
          <RevealGroup as="ul" className="grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {highlights.map((highlight) => (
              <li
                key={highlight.componentUid}
                className="border-band-edge flex flex-col gap-2 border-t pt-4"
              >
                {highlight.title !== null ? (
                  <h3 className="font-display text-lg leading-snug font-bold">{highlight.title}</h3>
                ) : null}
                {highlight.description !== null ? (
                  <p className="text-band-muted text-base leading-relaxed">
                    {highlight.description}
                  </p>
                ) : null}
              </li>
            ))}
          </RevealGroup>
        ) : null}
      </div>
    </section>
  );
}
