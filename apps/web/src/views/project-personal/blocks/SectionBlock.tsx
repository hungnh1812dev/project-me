import type { ComponentType, ReactNode } from 'react';
import { z } from 'zod';

import { MediaImage, type AboutMeMedia } from '@/features/about-me';
import { HTMLParser } from '@/lib/html-parser/HTMLParser';
import { hasText, plainTextOf } from '@/lib/text/TextTemplate.rules';

import { FLOW_DATA_SCHEMA, FlowDiagram } from './FlowDiagram';
import { LAYERS_DATA_SCHEMA, LayersDiagram } from './LayersDiagram';
import { RoleAnswers } from './RoleAnswers';
import { SEQUENCE_DATA_SCHEMA, SequenceDiagram } from './SequenceDiagram';

/** A block as the content API returns it (AM-13). */
export interface SectionBlockContent {
  componentUid: string;
  kind: string | null;
  body: string | null;
  image: AboutMeMedia | null;
  caption: string | null;
  data: unknown;
}

/** What a block shows: the kind it was drawn by and the element to render (AM-15). */
export interface SectionBlockView {
  id: string;
  kind: string;
  element: ReactNode;
}

export type BlockViewOf = (block: SectionBlockContent) => SectionBlockView | null;

/**
 * A kind that reads `data`: the block shows when `data` passes `schema`, drawn by `View`. Each kind's file
 * exports its schema and its view; the line in `BLOCK_VIEW_OF` joins them (AM-15).
 */
function blockWithData<T>(
  kind: string,
  schema: z.ZodType<T>,
  View: ComponentType<{ data: T }>,
): BlockViewOf {
  return (block) => {
    const result = schema.safeParse(block.data);
    return result.success
      ? { id: block.componentUid, kind, element: <View data={result.data} /> }
      : null;
  };
}

const MAX_POINT_ITEMS = 12;
const MAX_POINT_TITLE_LENGTH = 80;
const MAX_POINT_TEXT_LENGTH = 300;
const MAX_TABLE_ROWS = 20;
const MAX_TABLE_NAME_LENGTH = 40;
const MAX_TABLE_VALUE_LENGTH = 200;

const POINTS_DATA_SCHEMA = z.object({
  items: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(MAX_POINT_TITLE_LENGTH),
        text: z.string().trim().min(1).max(MAX_POINT_TEXT_LENGTH),
      }),
    )
    .min(1)
    .max(MAX_POINT_ITEMS),
});
const TABLE_DATA_SCHEMA = z.object({
  rows: z
    .array(
      z.tuple([
        z.string().trim().min(1).max(MAX_TABLE_NAME_LENGTH),
        z.string().trim().min(1).max(MAX_TABLE_VALUE_LENGTH),
      ]),
    )
    .min(1)
    .max(MAX_TABLE_ROWS),
});

// The roles schema lives here, not in RoleAnswers: that file is a client module, and a server import of a
// value from it is a client reference, not the schema.
const MIN_ROLES = 2;
const MAX_ROLES = 6;
const MAX_ROLE_NAME_LENGTH = 30;
const MAX_ROLE_NOTE_LENGTH = 200;
const MAX_DOCUMENT_LENGTH = 1200;
const MAX_ANSWER_LENGTH = 1200;

/** Plain text that keeps its line breaks, so it is trimmed only. */
const PREFORMATTED_TEXT = (maxLength: number) => z.string().trim().min(1).max(maxLength);

const ROLES_DATA_SCHEMA = z
  .object({
    document: PREFORMATTED_TEXT(MAX_DOCUMENT_LENGTH),
    roles: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(MAX_ROLE_NAME_LENGTH),
          note: z.string().trim().min(1).max(MAX_ROLE_NOTE_LENGTH),
          answer: PREFORMATTED_TEXT(MAX_ANSWER_LENGTH),
        }),
      )
      .min(MIN_ROLES)
      .max(MAX_ROLES),
  })
  .refine((data) => new Set(data.roles.map((role) => role.name)).size === data.roles.length, {
    message: 'role names must be unique',
  });

export type RolesData = z.infer<typeof ROLES_DATA_SCHEMA>;

/** One entry per `kind`: a new kind is its file and one line here (AM-15). */
const BLOCK_VIEW_OF: Readonly<Record<string, BlockViewOf>> = {
  text: (block) =>
    plainTextOf(block.body) === ''
      ? null
      : { id: block.componentUid, kind: 'text', element: <TextBlock body={block.body ?? ''} /> },
  image: (block) =>
    block.image !== null && hasText(block.image.url)
      ? {
          id: block.componentUid,
          kind: 'image',
          element: (
            <ImageBlock
              image={block.image}
              caption={hasText(block.caption) ? block.caption : null}
            />
          ),
        }
      : null,
  points: blockWithData('points', POINTS_DATA_SCHEMA, PointsBlock),
  table: blockWithData('table', TABLE_DATA_SCHEMA, TableBlock),
  flow: blockWithData('flow', FLOW_DATA_SCHEMA, FlowDiagram),
  sequence: blockWithData('sequence', SEQUENCE_DATA_SCHEMA, SequenceDiagram),
  layers: blockWithData('layers', LAYERS_DATA_SCHEMA, LayersDiagram),
  roles: blockWithData('roles', ROLES_DATA_SCHEMA, RoleAnswers),
};

/**
 * The view of a block, or `null` to leave it out: an unknown kind, no content, or `data` that fails its
 * schema. The log names the section and the kind, never the data (AM-15).
 */
export function blockViewOf(
  block: SectionBlockContent,
  sectionTitle: string | null,
): SectionBlockView | null {
  const view = hasText(block.kind)
    ? Object.hasOwn(BLOCK_VIEW_OF, block.kind)
      ? BLOCK_VIEW_OF[block.kind]?.(block)
      : undefined
    : undefined;
  if (view === undefined || view === null) {
    console.warn(
      `[about-me] block left out: section "${sectionTitle ?? ''}", kind "${block.kind ?? ''}"`,
    );
    return null;
  }
  return view;
}

function TextBlock({ body }: { body: string }) {
  return (
    <HTMLParser
      content={body}
      className="max-w-prose text-base leading-relaxed [&_a]:underline [&_ol]:list-decimal [&_ol]:pl-6 [&_p+p]:mt-3 [&_ul]:list-disc [&_ul]:pl-6"
    />
  );
}

function ImageBlock({ image, caption }: { image: AboutMeMedia; caption: string | null }) {
  return (
    <figure className="flex flex-col gap-2">
      <div className="border-border rounded-item overflow-hidden border">
        <MediaImage media={image} className="block h-auto w-full" />
      </div>
      {caption !== null ? (
        <figcaption className="text-muted-foreground text-sm">{caption}</figcaption>
      ) : null}
    </figure>
  );
}

function PointsBlock({ data }: { data: z.infer<typeof POINTS_DATA_SCHEMA> }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      {data.items.map((point, index) => (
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

function TableBlock({ data }: { data: z.infer<typeof TABLE_DATA_SCHEMA> }) {
  return (
    <dl className="border-border rounded-item divide-border divide-y border">
      {data.rows.map(([name, value], index) => (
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

/** One block of a section, as its kind drew it (AM-15). */
export function SectionBlock({ block }: { block: SectionBlockView }) {
  return block.element;
}
