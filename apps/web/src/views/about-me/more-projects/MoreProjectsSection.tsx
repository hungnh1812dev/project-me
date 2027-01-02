'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { Slider, SliderOptions } from '@abyss/ab-slider';
import { AbSlider, SliderCounter, useSliderState } from '@abyss/ab-slider/react';

import { RevealGroup } from '@/components/motion/Reveal';
import { ABOUT_ME_PAGE_PATHS } from '@/config/http/Api.endpoints';
import { ProjectCover } from '@/features/about-me';
import { hasText } from '@/lib/text/TextTemplate.rules';

import type { MoreProjectsView, PageAboutMeProject } from '../PageAboutMe.graphql';

/** Bounded, ends on the last card, settles softly (AM-4); the next card always shows at the edge through the slide size. */
const SLIDER_OPTIONS: SliderOptions = {
  loop: false,
  fillEdges: true,
  fillMarginPx: 0,
  settle: 'spring',
};
const SLIDER_CLASS_NAMES = {
  root: 'rounded-surface [--ab-slider-height:26rem] [--ab-slider-slide-size:85%] md:[--ab-slider-slide-size:45%] lg:[--ab-slider-slide-size:31%]',
  slide: 'pr-5',
};
const COUNTER_CLASS = 'ab-slider-counter [--ab-slider-control-button-size:2.75rem]';
/** Slack so a width that divides exactly (two cards of 50%) is not lost to rounding. */
const IN_VIEW_SLACK = 0.01;
const SLIDER_INDEX_STORAGE_KEY = 'about-me.more-projects.slider-index';

/** The first visible card the visitor left, kept for the session so Back from a project restores it (CABM-47). */
function readKeptIndex(total: number): number {
  if (typeof window === 'undefined') return 0;
  const kept = Number(window.sessionStorage.getItem(SLIDER_INDEX_STORAGE_KEY));
  return Number.isInteger(kept) && kept > 0 && kept < total ? kept : 0;
}

function keepIndex(index: number): void {
  window.sessionStorage.setItem(SLIDER_INDEX_STORAGE_KEY, String(index));
}

/** The cards in view as `1-3 / 10`; one card reads `4 / 10` (AM-4). */
export function positionTextOf(index: number, cardsInView: number, total: number): string {
  const first = index + 1;
  const last = Math.min(index + Math.max(cardsInView, 1), total);
  return first >= last ? `${first} / ${total}` : `${first}-${last} / ${total}`;
}

function useCardsInView(slider: Slider | undefined): number {
  const [cardsInView, setCardsInView] = useState(1);
  useEffect(() => {
    if (!slider) return undefined;
    const measure = () => {
      const cardWidth = slider.slides[0]?.offsetWidth ?? 0;
      const whole = cardWidth > 0 ? slider.root.clientWidth / cardWidth + IN_VIEW_SLACK : 1;
      setCardsInView(Math.max(1, Math.floor(whole)));
    };
    measure();
    return slider.on('resize', measure);
  }, [slider]);
  return cardsInView;
}

function ProjectCard({ project, hasTitle }: { project: PageAboutMeProject; hasTitle: boolean }) {
  const NameHeading = hasTitle ? 'h4' : 'h3';
  return (
    <Link
      href={ABOUT_ME_PAGE_PATHS.project(project.documentId)}
      draggable={false}
      className="group focus-visible:ring-ring rounded-surface flex h-full flex-col gap-3 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset [&_img]:pointer-events-none"
    >
      <ProjectCover
        cover={project.cover}
        name={project.name}
        className="border-border rounded-surface aspect-[16/10] shrink-0 overflow-hidden border"
      />
      <NameHeading className="font-display text-lg leading-snug font-bold text-balance group-hover:underline">
        {project.name}
      </NameHeading>
      {hasText(project.summary) ? (
        <p className="text-muted-foreground line-clamp-3 text-sm leading-relaxed">
          {project.summary}
        </p>
      ) : null}
    </Link>
  );
}

/** The projects after the first two as a slider of cards, every card a link, and the link to the list (AM-4, AM-18). */
export function MoreProjectsSection({ moreProjects }: { moreProjects: MoreProjectsView }) {
  const { title, projects, previousLabel, nextLabel, allProjects } = moreProjects;
  const [slider, setSlider] = useState<Slider>();
  const [options] = useState<SliderOptions>(() => ({
    ...SLIDER_OPTIONS,
    initialIndex: readKeptIndex(moreProjects.projects.length),
  }));
  const { isActive } = useSliderState(slider);
  const cardsInView = useCardsInView(slider);
  const labels = {
    ...(previousLabel !== null ? { previous: previousLabel } : {}),
    ...(nextLabel !== null ? { next: nextLabel } : {}),
  };
  return (
    <RevealGroup className="flex flex-col gap-6">
      {projects.length > 0 ? (
        <>
          {title !== null ? (
            <h3 className="font-display text-2xl leading-tight font-extrabold tracking-tight text-balance">
              {title}
            </h3>
          ) : null}
          <AbSlider
            {...(title !== null ? { label: title } : {})}
            options={options}
            onChange={({ index }) => keepIndex(index)}
            classNames={SLIDER_CLASS_NAMES}
            onReady={setSlider}
          >
            {projects.map((project) => (
              <div key={project.documentId} className="h-full">
                <ProjectCard project={project} hasTitle={title !== null} />
              </div>
            ))}
          </AbSlider>
        </>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-4">
        {isActive ? (
          <SliderCounter
            slider={slider}
            className={COUNTER_CLASS}
            labels={labels}
            renderCount={(position) => (
              <span aria-live="polite">
                {positionTextOf(position, cardsInView, projects.length)}
              </span>
            )}
          />
        ) : (
          <span />
        )}
        {allProjects !== null ? (
          <Link
            href={ABOUT_ME_PAGE_PATHS.PROJECTS}
            className="text-primary focus-visible:ring-ring rounded-item inline-flex min-h-11 items-center font-semibold underline underline-offset-4 hover:no-underline focus-visible:ring-2 focus-visible:outline-none"
          >
            {allProjects.label} ({allProjects.total}) <span aria-hidden="true">→</span>
          </Link>
        ) : null}
      </div>
    </RevealGroup>
  );
}
