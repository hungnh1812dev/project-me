import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { ABOUT_ME_PAGE_PATHS } from '@/config/http/Api.endpoints';
import { shareImageOf } from '@/features/about-me/ShareImage.server';
import { profilePageJsonLd, StructuredData } from '@/features/about-me/StructuredData';
import { pageMetadataOf, pageUrlOf, titleOf } from '@/features/page-metadata/PageMetadata.server';

import { HeroSection } from './hero/HeroSection';
import { MoreProjectsSection } from './more-projects/MoreProjectsSection';
import { loadPageAboutMe, type PageAboutMeSections } from './PageAboutMe.data';
import { PersonalProjectSection } from './personal-project/PersonalProjectSection';
import { SelectedWorkSection } from './selected-work/SelectedWorkSection';
import { AboutSkillsSection } from './skills/AboutSkillsSection';

const SKILL_SEPARATOR = ', ';

/** The first skill group's skills: the structured data's `knowsAbout` and the share picture's muted line (AM-19). */
function firstSkillsOf(sections: PageAboutMeSections): readonly string[] {
  return sections.skills?.groups[0]?.skills ?? [];
}

/** Title from the hero's name and headline, description from its introduction (AM-11, AM-19). */
export async function generateMetadata(): Promise<Metadata> {
  const sections = await loadPageAboutMe();
  const hero = sections?.hero ?? null;
  const title = titleOf(hero?.name, hero?.headline);
  if (hero === null || title === null) return {};
  return pageMetadataOf({
    path: ABOUT_ME_PAGE_PATHS.ABOUT_ME,
    title,
    description: hero.introduction ?? hero.headline,
    imageAlt: title,
    stored: sections?.metadata,
    hideSearchEngine: sections?.hideSearchEngine,
  });
}

/** The drawn share picture: name, headline, first skills and portrait (AM-19); 404 while there is no hero. */
export async function shareImageOfPageAboutMe(): Promise<Response> {
  const sections = await loadPageAboutMe();
  const hero = sections?.hero ?? null;
  if (sections === null || hero === null) return new Response(null, { status: 404 });
  return shareImageOf({
    title: hero.name ?? hero.headline,
    subtitle: hero.name !== null ? hero.headline : null,
    footnote: firstSkillsOf(sections).join(SKILL_SEPARATOR),
    portraitUrl: hero.portrait?.url ?? null,
  });
}

/** `/about-me` (AM-3 to AM-6): the hero, selected work with more projects, the personal project band, and skills; a section with no data is left out (AM-9). */
export default async function PageAboutMe() {
  const sections = await loadPageAboutMe();
  if (sections === null) notFound();
  return (
    <>
      {sections.hero !== null ? (
        <StructuredData
          data={profilePageJsonLd({
            url: pageUrlOf(ABOUT_ME_PAGE_PATHS.ABOUT_ME),
            person: {
              name: sections.hero.name,
              jobTitle: sections.hero.headline,
              links: sections.hero.contactLinks,
              skills: firstSkillsOf(sections),
            },
          })}
        />
      ) : null}
      <div data-wide-page className="flex flex-col gap-16 sm:gap-20">
        {sections.hero !== null ? <HeroSection hero={sections.hero} /> : null}
        {sections.selectedWork !== null ? (
          <SelectedWorkSection selectedWork={sections.selectedWork}>
            {sections.moreProjects !== null ? (
              <MoreProjectsSection moreProjects={sections.moreProjects} />
            ) : null}
          </SelectedWorkSection>
        ) : null}
        {sections.personalProject !== null ? (
          <PersonalProjectSection personalProject={sections.personalProject} />
        ) : null}
        {sections.skills !== null ? <AboutSkillsSection skills={sections.skills} /> : null}
      </div>
    </>
  );
}
