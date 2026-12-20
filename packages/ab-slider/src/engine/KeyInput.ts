import type { SliderDirection } from './Layout';

export interface KeyInputConfig {
  root: HTMLElement;
  direction: SliderDirection;
  /** When `false` the keys do nothing, but keyboard focus is still tracked. */
  areKeysEnabled: boolean;
  isActive: () => boolean;
  onPrevious: () => void;
  onNext: () => void;
  onFirst: () => void;
  onLast: () => void;
  onKeyboardFocusChange: (isKeyboardFocused: boolean) => void;
}

export interface KeyInput {
  readonly isKeyboardFocused: boolean;
  destroy(): void;
}

const KEYS_BY_DIRECTION = {
  horizontal: { previous: 'ArrowLeft', next: 'ArrowRight' },
  vertical: { previous: 'ArrowUp', next: 'ArrowDown' },
} as const;

function isTextEntry(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

/**
 * Tracks whether focus inside the root came from the keyboard, and maps the arrow, Home and
 * End keys while it did (AS-14). A focus that follows a pointer press does not count.
 */
export function createKeyInput(config: KeyInputConfig): KeyInput {
  const { root, direction, areKeysEnabled, isActive } = config;
  const keys = KEYS_BY_DIRECTION[direction];
  let isKeyboardFocused = false;
  let isPointerPressed = false;

  function setKeyboardFocused(next: boolean): void {
    if (next === isKeyboardFocused) return;
    isKeyboardFocused = next;
    config.onKeyboardFocusChange(next);
  }

  function handlePointerDown(): void {
    isPointerPressed = true;
    setKeyboardFocused(false);
  }

  function handlePointerEnd(): void {
    isPointerPressed = false;
  }

  function handleFocusIn(): void {
    if (!isPointerPressed) setKeyboardFocused(true);
  }

  function handleFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget;
    if (next instanceof Node && root.contains(next)) return;
    setKeyboardFocused(false);
  }

  function actionFor(key: string): (() => void) | undefined {
    if (key === keys.previous) return config.onPrevious;
    if (key === keys.next) return config.onNext;
    if (key === 'Home') return config.onFirst;
    if (key === 'End') return config.onLast;
    return undefined;
  }

  function handleKeyDown(event: KeyboardEvent): void {
    if (!areKeysEnabled || !isKeyboardFocused || !isActive()) return;
    if (event.ctrlKey || event.altKey || event.metaKey || isTextEntry(event.target)) return;
    const action = actionFor(event.key);
    if (!action) return;
    event.preventDefault();
    action();
  }

  root.addEventListener('pointerdown', handlePointerDown, true);
  root.addEventListener('focusin', handleFocusIn);
  root.addEventListener('focusout', handleFocusOut);
  root.addEventListener('keydown', handleKeyDown);
  window.addEventListener('pointerup', handlePointerEnd, true);
  window.addEventListener('pointercancel', handlePointerEnd, true);

  return {
    get isKeyboardFocused() {
      return isKeyboardFocused;
    },
    destroy() {
      root.removeEventListener('pointerdown', handlePointerDown, true);
      root.removeEventListener('focusin', handleFocusIn);
      root.removeEventListener('focusout', handleFocusOut);
      root.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('pointerup', handlePointerEnd, true);
      window.removeEventListener('pointercancel', handlePointerEnd, true);
    },
  };
}
