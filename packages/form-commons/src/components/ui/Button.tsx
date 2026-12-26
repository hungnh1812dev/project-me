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
    "relative inline-flex shrink-0 cursor-pointer appearance-none border border-transparent bg-transparent items-center justify-center gap-2 rounded-control text-sm font-medium whitespace-nowrap disabled:pointer-events-none disabled:opacity-50 disabled:shadow-none aria-busy:cursor-progress [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
    'transition-[color,background-color,box-shadow,transform] duration-(--duration-fast) active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100',
    CONTROL_FOCUS_RING_ONLY_CLASSES,
  ],
  {
    variants: {
      variant: {
        primary:
          'bg-primary bg-(image:--gradient-primary) text-primary-foreground shadow-primary hover:bg-primary-hover hover:bg-none hover:shadow-primary-hover active:bg-primary-pressed',
        secondary:
          'border-secondary-border bg-secondary text-secondary-foreground hover:bg-secondary-hover active:bg-secondary-hover',
        success:
          'bg-success text-success-foreground hover:bg-success-hover active:bg-success-hover',
        warning:
          'border-warning bg-warning-soft text-warning-strong hover:bg-warning/20 active:bg-warning/30',
        destructive:
          'bg-destructive bg-(image:--gradient-destructive) text-destructive-foreground hover:bg-destructive-hover hover:bg-none active:bg-destructive-pressed ' +
          CONTROL_FOCUS_DESTRUCTIVE_CLASSES,
        ghost: 'text-foreground hover:bg-accent hover:text-accent-foreground active:bg-accent',
        link: 'text-primary underline-offset-4 hover:underline',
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
    /** Shows a spinner, keeps the button's width and blocks repeat clicks. */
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
            'animate-fade-in absolute inline-flex',
            SPINNER_COLOR_CLASSES[variant ?? 'secondary'],
          )}
        >
          <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
        </span>
      ) : null}
    </button>
  );
}

export { Button, buttonVariants, type ButtonProps };
