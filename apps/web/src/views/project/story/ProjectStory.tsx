import { Reveal } from '@/components/motion/Reveal';
import { MediaImage } from '@/features/about-me';
import { HTMLParser } from '@/lib/html-parser/HTMLParser';

import type { ProjectView } from '../PageProject.graphql';

const BODY_CLASS = 'text-foreground max-w-prose text-base [&_a]:underline [&_p+p]:mt-3';
const HEADING_CLASS = 'font-display text-xl font-extrabold tracking-tight';

/** The challenge, approach and outcome under their labels, then the images with their captions (AM-7). */
export function ProjectStory({ project }: { project: ProjectView }) {
  const { labels } = project;
  const steps = [
    { key: 'challenge', label: labels.challenge, body: project.challenge },
    { key: 'approach', label: labels.approach, body: project.approach },
    { key: 'outcome', label: labels.outcome, body: project.outcome },
  ].filter((step) => step.body !== null);
  return (
    <>
      {steps.map(({ key, label, body }) => (
        <Reveal as="section" key={key} className="flex flex-col gap-3">
          {label !== null ? <h2 className={HEADING_CLASS}>{label}</h2> : null}
          <HTMLParser content={body} className={BODY_CLASS} />
        </Reveal>
      ))}
      {project.images.map(({ key, image, caption }) => (
        <Reveal as="figure" key={key} className="flex flex-col gap-2">
          <div className="border-border rounded-surface overflow-hidden border">
            <MediaImage media={image} className="block h-auto w-full" />
          </div>
          {caption !== null ? (
            <figcaption className="text-muted-foreground text-sm">{caption}</figcaption>
          ) : null}
        </Reveal>
      ))}
    </>
  );
}
