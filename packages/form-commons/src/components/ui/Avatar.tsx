import * as React from 'react';
import { cn } from 'cn';
import { Avatar as AvatarPrimitive } from 'radix-ui';

/** First code point, so an emoji is never split into a lone surrogate. */
function firstLetterOf(text: string): string {
  return Array.from(text)[0] ?? '';
}

/** First letters of the first and last word of the name, upper case; the email's first letter when the name is blank. */
export function initialsOf(displayName: string, email = ''): string {
  const words = displayName.trim().split(/\s+/).filter(Boolean);
  const first = words[0];
  const last = words.at(-1);
  if (first === undefined || last === undefined) return firstLetterOf(email.trim()).toUpperCase();
  const letters =
    words.length === 1 ? firstLetterOf(first) : firstLetterOf(first) + firstLetterOf(last);
  return letters.toUpperCase();
}

export interface AvatarProps extends Omit<React.ComponentProps<'span'>, 'children'> {
  /** Image address; without one, or when it fails to load, the initials show. */
  src?: string | null;
  name: string;
  email?: string;
}

/** Round avatar: the image is decorative (the control around it carries the accessible name), the initials are the fallback. Size comes from `className` (default `size-9`). */
export function Avatar({ src, name, email = '', className, ...props }: AvatarProps) {
  return (
    <AvatarPrimitive.Root
      data-slot="avatar"
      className={cn(
        'bg-nav-active text-nav-active-foreground ring-border relative flex size-9 shrink-0 overflow-hidden rounded-full text-sm font-semibold shadow-xs ring-1',
        className,
      )}
      {...props}
    >
      {src ? (
        <AvatarPrimitive.Image
          data-slot="avatar-image"
          src={src}
          alt=""
          className="aspect-square size-full rounded-full object-cover"
        />
      ) : null}
      <AvatarPrimitive.Fallback
        data-slot="avatar-fallback"
        aria-hidden="true"
        className="flex size-full items-center justify-center"
      >
        {initialsOf(name, email)}
      </AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  );
}
