import { Reveal, RevealGroup } from '@/components/motion/Reveal';
import { ABOUT_ME_SECTION_ANCHORS } from '@/features/about-me';

import type { SkillsView } from '../PageAboutMe.graphql';

const TITLE_ID = 'skills-title';

/**
 * The size of the skills of the first four groups (AM-6): 22 px falling to 16 px, the fourth size
 * kept for every later group, so no skill competes with a heading.
 */
const SKILL_SIZE_CLASSES = [
  'text-[1.375rem] font-bold',
  'text-[1.1875rem] font-semibold',
  'text-[1.0625rem] font-medium',
  'text-base font-medium',
] as const;

const LAST_SKILL_SIZE_CLASS = 'text-base font-medium';

/** One row per skill group: name and description at the left, the skills as text at the right (AM-6). */
export function AboutSkillsSection({ skills }: { skills: SkillsView }) {
  return (
    <section
      id={ABOUT_ME_SECTION_ANCHORS.SKILLS}
      {...(skills.title !== null ? { 'aria-labelledby': TITLE_ID } : {})}
      className="border-border flex scroll-mt-20 flex-col gap-6 border-t pt-12"
    >
      {skills.title !== null ? (
        <Reveal
          as="h2"
          id={TITLE_ID}
          className="font-display text-2xl leading-tight font-extrabold tracking-tight text-balance sm:text-3xl"
        >
          {skills.title}
        </Reveal>
      ) : null}
      <RevealGroup>
        {skills.groups.map((group, index) => (
          <div
            key={`${group.name}|${index}`}
            className="border-border grid gap-2 border-t py-4 md:grid-cols-[18rem_minmax(0,1fr)] md:gap-8"
          >
            <div>
              {group.name !== null ? <h3 className="text-base font-bold">{group.name}</h3> : null}
              {group.description !== null ? (
                <p className="text-muted-foreground text-sm leading-normal">{group.description}</p>
              ) : null}
            </div>
            <ul
              className={`flex flex-wrap gap-x-5 gap-y-1 leading-snug ${SKILL_SIZE_CLASSES[index] ?? LAST_SKILL_SIZE_CLASS}`}
            >
              {group.skills.map((skill) => (
                <li key={skill}>{skill}</li>
              ))}
            </ul>
          </div>
        ))}
      </RevealGroup>
    </section>
  );
}
