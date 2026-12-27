import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from 'cn';
import { Slot } from 'radix-ui';

import {
  CONTROL_FOCUS_DESTRUCTIVE_CLASSES,
  CONTROL_FOCUS_RING_ONLY_CLASSES,
} from '@/components/ui/Control.constants';

/**
 * Variants follow the action's meaning (ui-direction §2):
 * primary = the one main action of a view, secondary = alternatives,
 * success = approve/complete, warning = risky but reversible,
 * destructive = irreversible (always behind a confirm), ghost/link = tertiary.
 */
const buttonVariants = cva(
  [
    "relative inline-flex shrink-0 cursor-pointer appearance-none border border-transparent bg-transparent items-center justify-center gap-2 rounded-control text-sm font-medium whitespace-nowrap disabled:[pointer-events:var(--disabled-pointer-events)] disabled:cursor-(--disabled-cursor) disabled:opacity-50 disabled:shadow-none aria-busy:cursor-progress aria-busy:opacity-(--loading-opacity) [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
    'transition-[color,background-color,box-shadow,transform] duration-(--duration-fast) not-disabled:active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100',
    CONTROL_FOCUS_RING_ONLY_CLASSES,
  ],
  {
    variants: {
      variant: {
        primary:
          'bg-primary bg-(image:--gradient-primary) text-primary-foreground shadow-primary not-disabled:hover:bg-primary-hover not-disabled:hover:bg-none not-disabled:hover:shadow-primary-hover not-disabled:active:bg-primary-pressed not-disabled:active:bg-none',
        secondary:
          'border-secondary-border bg-secondary text-secondary-foreground not-disabled:hover:bg-secondary-hover not-disabled:active:bg-secondary-pressed',
        success:
          'bg-success text-success-foreground not-disabled:hover:bg-success-hover not-disabled:active:bg-success-pressed',
        warning:
          'border-warning bg-warning-soft text-warning-strong not-disabled:hover:bg-warning/20 not-disabled:active:bg-warning/30',
        destructive:
          'bg-destructive bg-(image:--gradient-destructive) text-destructive-foreground not-disabled:hover:bg-destructive-hover not-disabled:hover:bg-none not-disabled:active:bg-destructive-pressed not-disabled:active:bg-none ' +
          CONTROL_FOCUS_DESTRUCTIVE_CLASSES,
        ghost:
          'text-foreground not-disabled:hover:bg-accent not-disabled:hover:text-accent-foreground not-disabled:active:bg-accent-pressed',
        link: 'text-primary underline-offset-4 not-disabled:hover:underline not-disabled:active:text-link-pressed',
      },
      size: {
        sm: 'h-8 gap-1.5 px-3 has-[>svg]:px-2.5',
        md: 'h-9 px-4 py-2 has-[>svg]:px-3',
        lg: 'h-10 px-6 has-[>svg]:px-4',
        icon: 'size-9',
      },
    },
    defaultVariants: {
      variant: 'secondary',
      size: 'md',
    },
  },
);

/** The label turns transparent while loading, so the spinner names its colour itself. */
const SPINNER_COLOR_CLASSES = {
  primary: 'text-primary-foreground',
  secondary: 'text-secondary-foreground',
  success: 'text-success-foreground',
  warning: 'text-warning-strong',
  destructive: 'text-destructive-foreground',
  ghost: 'text-foreground',
  link: 'text-primary',
} as const;

type ButtonProps = React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    /** Lays a spinner over the button, keeps the button's width and blocks repeat clicks. */
    loading?: boolean;
  };

function Button({
  className,
  variant = 'secondary',
  size = 'md',
  asChild = false,
  loading = false,
  disabled,
  children,
  ...props
}: ButtonProps) {
  if (asChild) {
    return (
      <Slot.Root
        data-slot="button"
        data-variant={variant}
        data-size={size}
        className={cn(buttonVariants({ variant, size, className }))}
        {...props}
      >
        {children}
      </Slot.Root>
    );
  }

  return (
    <button
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }), loading && 'text-transparent')}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {children}
      {loading ? (
        <span
          data-slot="button-spinner"
          aria-hidden="true"
          className={cn(
            'animate-fade-in absolute inset-0 inline-flex items-center justify-center',
            SPINNER_COLOR_CLASSES[variant ?? 'secondary'],
          )}
        >
          <span className="size-4 animate-spin rounded-full border-2 border-current/(--spinner-ring) border-t-current/(--spinner-head)" />
        </span>
      ) : null}
    </button>
  );
}

export { Button, buttonVariants, type ButtonProps };
