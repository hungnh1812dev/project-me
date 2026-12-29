import { notFound } from 'next/navigation';

import { HeroSection } from './hero/HeroSection';
import { loadPageAboutMe } from './PageAboutMe.data';
import { SelectedWorkSection } from './selected-work/SelectedWorkSection';
import { SkillsSection } from './skills/SkillsSection';

/** `/about-me` (AM-3, AM-4, AM-6): the hero, selected work and skills; a section with no data is left out (AM-9). */
export default async function PageAboutMe() {
  const sections = await loadPageAboutMe();
  if (sections === null) notFound();
  return (
    <div data-wide-page className="flex flex-col gap-16 sm:gap-20">
      {sections.hero !== null ? <HeroSection hero={sections.hero} /> : null}
      {sections.selectedWork !== null ? (
        <SelectedWorkSection selectedWork={sections.selectedWork} />
      ) : null}
      {sections.skills !== null ? <SkillsSection skills={sections.skills} /> : null}
    </div>
  );
}
