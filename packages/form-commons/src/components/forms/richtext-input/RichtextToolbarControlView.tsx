import * as React from 'react';
import { cn } from 'cn';
import { Check, ChevronDown, Palette } from 'lucide-react';
import { Toolbar } from 'radix-ui';

import { Button } from '@/components/ui/Button';
import { CONTROL_FOCUS_CLASSES } from '@/components/ui/Control.constants';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/DropdownMenu';
import { IconButton } from '@/components/ui/IconButton';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/Popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/Tooltip';

import type { RichtextToolbarColors } from './RichtextTextColor';
import type { RichtextToolbarControl } from './RichtextToolbar';

function ColorControl({
  control,
  disabled,
}: {
  control: RichtextToolbarColors;
  disabled: boolean;
}) {
  const [isOpen, setIsOpen] = React.useState(false);
  const choose = (run: () => void) => {
    run();
    setIsOpen(false);
  };
  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Toolbar.Button asChild disabled={disabled}>
          <IconButton type="button" variant="ghost" label={control.label} className="size-8">
            <Palette
              aria-hidden
              style={control.currentHex ? { color: control.currentHex } : undefined}
            />
          </IconButton>
        </Toolbar.Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto" aria-label={control.label}>
        <div className="grid grid-cols-5 gap-1">
          {control.swatches.map((swatch) => (
            <button
              key={swatch.key}
              type="button"
              aria-label={swatch.label}
              aria-pressed={swatch.isActive}
              title={swatch.label}
              onClick={() => choose(swatch.run)}
              style={{ backgroundColor: swatch.hex ?? undefined }}
              className={cn(
                'text-primary-foreground border-border rounded-control flex size-7 items-center justify-center border outline-none',
                CONTROL_FOCUS_CLASSES,
              )}
            >
              {swatch.isActive && <Check aria-hidden className="size-4" />}
            </button>
          ))}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mt-2 w-full"
          onClick={() => choose(control.clear.run)}
        >
          {control.clear.label}
        </Button>
      </PopoverContent>
    </Popover>
  );
}

/** One toolbar control: a button, a menu or the colour popover. */
function ToolbarControl({
  control,
  disabled,
}: {
  control: RichtextToolbarControl;
  disabled: boolean;
}) {
  if (control.kind === 'colors') return <ColorControl control={control} disabled={disabled} />;
  if (control.kind === 'button') {
    const Icon = control.icon;
    return (
      <Toolbar.Button asChild disabled={disabled}>
        <IconButton
          type="button"
          variant="ghost"
          label={control.label}
          aria-pressed={control.isActive}
          aria-disabled={control.isDisabled || undefined}
          className={cn(
            'size-8 aria-disabled:cursor-default aria-disabled:opacity-50',
            control.isActive && 'bg-accent',
          )}
          onClick={control.isDisabled ? undefined : control.run}
        >
          <Icon aria-hidden />
        </IconButton>
      </Toolbar.Button>
    );
  }
  return (
    <DropdownMenu>
      {control.icon ? (
        <DropdownMenuTrigger asChild>
          <Toolbar.Button asChild disabled={disabled}>
            <IconButton
              type="button"
              variant="ghost"
              label={control.label}
              className="size-8"
              disabled={disabled}
            >
              <control.icon aria-hidden />
            </IconButton>
          </Toolbar.Button>
        </DropdownMenuTrigger>
      ) : (
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <Toolbar.Button asChild disabled={disabled}>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`${control.label}: ${control.currentLabel}`}
                  disabled={disabled}
                >
                  {control.currentLabel}
                  <ChevronDown aria-hidden />
                </Button>
              </Toolbar.Button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent>{control.label}</TooltipContent>
        </Tooltip>
      )}
      <DropdownMenuContent align="start">
        {control.items.map((item) => (
          <DropdownMenuItem
            key={item.key}
            aria-current={item.isActive || undefined}
            className={cn(item.isActive && 'bg-accent')}
            onSelect={item.run}
          >
            {item.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export { ToolbarControl };
