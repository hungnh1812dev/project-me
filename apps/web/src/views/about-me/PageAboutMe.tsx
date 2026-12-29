import { notFound } from 'next/navigation';

import { HeroSection } from './hero/HeroSection';
import { MoreProjectsSection } from './more-projects/MoreProjectsSection';
import { loadPageAboutMe } from './PageAboutMe.data';
import { PersonalProjectSection } from './personal-project/PersonalProjectSection';
import { SelectedWorkSection } from './selected-work/SelectedWorkSection';
import { AboutSkillsSection } from './skills/AboutSkillsSection';

/** `/about-me` (AM-3 to AM-6): the hero, selected work with more projects, the personal project band, and skills; a section with no data is left out (AM-9). */
export default async function PageAboutMe() {
  const sections = await loadPageAboutMe();
  if (sections === null) notFound();
  return (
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
  );
}
