import { z } from 'zod';

import { MediaImage, plainTextOf, type AboutMeMedia } from '@/features/about-me';
import { HTMLParser } from '@/lib/html-parser/HTMLParser';
import { hasText } from '@/lib/text/TextTemplate.rules';

/** A block as the content API returns it (AM-13). */
export interface SectionBlockContent {
  componentUid: string;
  kind: string | null;
  body: string | null;
  image: AboutMeMedia | null;
  caption: string | null;
  data: unknown;
}

export interface PointView {
  title: string;
  text: string;
}

/** What a block shows, by `kind` (AM-15); a block that fails its checks has no view and is left out. */
export type SectionBlockView = { id: string } & (
  | { kind: 'text'; body: string }
  | { kind: 'image'; image: AboutMeMedia; caption: string | null }
  | { kind: 'points'; points: PointView[] }
  | { kind: 'table'; rows: [name: string, value: string][] }
);

const POINTS_DATA_SCHEMA = z.object({
  items: z
    .array(z.object({ title: z.string().trim().min(1), text: z.string().trim().min(1) }))
    .min(1),
});
const TABLE_DATA_SCHEMA = z.object({
  rows: z.array(z.tuple([z.string().trim().min(1), z.string().trim().min(1)])).min(1),
});

type BlockViewOf = (block: SectionBlockContent) => SectionBlockView | null;

function viewOfBlockWithData<T>(
  schema: z.ZodType<T>,
  build: (id: string, data: T) => SectionBlockView,
): BlockViewOf {
  return (block) => {
    const result = schema.safeParse(block.data);
    return result.success ? build(block.componentUid, result.data) : null;
  };
}

/** One entry per `kind`: a new kind is added here, in `SectionBlockView` and in `SectionBlock` (AM-15). */
const BLOCK_VIEW_OF: Readonly<Record<string, BlockViewOf>> = {
  text: (block) =>
    plainTextOf(block.body) === ''
      ? null
      : { id: block.componentUid, kind: 'text', body: block.body ?? '' },
  image: (block) =>
    block.image !== null && hasText(block.image.url)
      ? {
          id: block.componentUid,
          kind: 'image',
          image: block.image,
          caption: hasText(block.caption) ? block.caption : null,
        }
      : null,
  points: viewOfBlockWithData(POINTS_DATA_SCHEMA, (id, data) => ({
    id,
    kind: 'points',
    points: data.items,
  })),
  table: viewOfBlockWithData(TABLE_DATA_SCHEMA, (id, data) => ({
    id,
    kind: 'table',
    rows: data.rows,
  })),
};

/**
 * The view of a block, or `null` to leave it out: an unknown kind, no content, or `data` that fails its
 * schema. The log names the section and the kind, never the data (AM-15).
 */
export function blockViewOf(
  block: SectionBlockContent,
  sectionTitle: string | null,
): SectionBlockView | null {
  const view = hasText(block.kind) ? BLOCK_VIEW_OF[block.kind]?.(block) : undefined;
  if (view === undefined || view === null) {
    console.warn(
      `[about-me] block left out: section "${sectionTitle ?? ''}", kind "${block.kind ?? ''}"`,
    );
    return null;
  }
  return view;
}

function PointsBlock({ points }: { points: PointView[] }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {points.map((point, index) => (
        <li
          key={`${index}-${point.title}`}
          className="border-border rounded-item bg-card border p-4"
        >
          <h3 className="font-display text-lg leading-tight font-bold">{point.title}</h3>
          <p className="text-muted-foreground mt-1 text-base leading-relaxed">{point.text}</p>
        </li>
      ))}
    </ul>
  );
}

function TableBlock({ rows }: { rows: [name: string, value: string][] }) {
  return (
    <dl className="border-border rounded-item divide-border divide-y border">
      {rows.map(([name, value], index) => (
        <div
          key={`${index}-${name}`}
          className="grid gap-1 p-3 sm:grid-cols-[12rem_minmax(0,1fr)] sm:gap-4"
        >
          <dt className="text-foreground font-semibold">{name}</dt>
          <dd className="text-muted-foreground">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** One block of a section, drawn by its kind (AM-15). */
export function SectionBlock({ block }: { block: SectionBlockView }) {
  switch (block.kind) {
    case 'text':
      return (
        <HTMLParser
          content={block.body}
          className="max-w-prose text-base leading-relaxed [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-6 [&_p+p]:mt-3 [&_ul]:list-disc [&_ul]:pl-6"
        />
      );
    case 'image':
      return (
        <figure className="flex flex-col gap-2">
          <div className="border-border rounded-item overflow-hidden border">
            <MediaImage media={block.image} className="block h-auto w-full" />
          </div>
          {block.caption !== null ? (
            <figcaption className="text-muted-foreground text-sm">{block.caption}</figcaption>
          ) : null}
        </figure>
      );
    case 'points':
      return <PointsBlock points={block.points} />;
    case 'table':
      return <TableBlock rows={block.rows} />;
  }
}
