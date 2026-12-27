import type { ReactNode } from 'react';

export type ChipTone = 'neutral' | 'success' | 'warning' | 'error' | 'info';

/** Tinted fills with strong text; the neutral one stays visible on a hovered table row. */
const TONE_CLASSES: Readonly<Record<ChipTone, string>> = {
  neutral: 'bg-accent-pressed text-foreground',
  success: 'bg-success-soft text-success-strong',
  warning: 'bg-warning-soft text-warning-strong',
  error: 'bg-destructive-soft text-destructive-strong',
  info: 'bg-info-soft text-info-strong',
};

/** A state or role as text on a tinted chip (ADM-17): the tone repeats what the text says. */
export function Chip({
  tone = 'neutral',
  title,
  children,
}: {
  tone?: ChipTone;
  /** Native tooltip, for text the chip shortens. */
  title?: string | undefined;
  children: ReactNode;
}) {
  return (
    <span
      title={title}
      className={`inline-flex items-center rounded-item px-2 py-0.5 text-xs font-medium whitespace-nowrap ${TONE_CLASSES[tone]}`}
    >
      {children}
    </span>
  );
}
