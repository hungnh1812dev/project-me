import {
  Children,
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { flushSync } from 'react-dom';

import {
  createSlider,
  SLIDER_CLASS,
  type Slider,
  type SliderEventMap,
  type SliderOptions,
} from '../engine';
import {
  isVirtualActive,
  VIRTUAL_DEFAULTS,
  VirtualSlidesPlugin,
} from '../plugins/VirtualSlidesPlugin';

export interface AbSliderClassNames {
  root?: string;
  track?: string;
  slide?: string;
  column?: string;
  inactive?: string;
}

/** What a virtual slider reports and accepts; with too few items it falls back to the slide index. */
export type VirtualSlides = Pick<VirtualSlidesPlugin, 'itemIndex' | 'slideToItem' | 'isVirtual'>;

export interface AbSliderProps {
  options?: SliderOptions;
  /** Accessible name of the region (AS-42). */
  label?: string;
  /** Children grouped into one column of `rows` items per slide. */
  rows?: number;
  classNames?: AbSliderClassNames;
  /** `virtual` is set when `itemCount` is given: `itemIndex` and `slideToItem` (AS-27). */
  onReady?: (slider: Slider, virtual?: VirtualSlides) => void;
  onChange?: (payload: SliderEventMap['change']) => void;
  onActiveChange?: (payload: SliderEventMap['activeChange']) => void;
  onMove?: (payload: SliderEventMap['move']) => void;
  /** `false` renders the children in a plain wrapper and creates no slider. */
  enabled?: boolean;
  /** Virtual slides (AS-27): `itemCount` items shown through `windowSize` slide elements; children are ignored. */
  itemCount?: number;
  /** Content of one item; React owns every node, the slider only moves them. */
  renderItem?: (itemIndex: number) => ReactNode;
  windowSize?: number;
  minItems?: number;
  children?: ReactNode;
}

const DEFAULT_ROWS = 1;

function joinClasses(...names: Array<string | undefined>): string {
  return names.filter(Boolean).join(' ');
}

function isSameOptions(first: SliderOptions | undefined, second: SliderOptions | undefined) {
  if (first === second) return true;
  if (!first || !second) return false;
  const firstEntries = Object.entries(first);
  if (firstEntries.length !== Object.keys(second).length) return false;
  return firstEntries.every(([key, value]) => {
    const other: unknown = (second as Record<string, unknown>)[key];
    if (Object.is(value, other)) return true;
    return isSameShallow(value, other);
  });
}

/** Arrays and plain objects (`plugins`, `labels`) are equal when their items are. */
function isSameShallow(first: unknown, second: unknown): boolean {
  if (Array.isArray(first) && Array.isArray(second)) {
    return first.length === second.length && first.every((item, at) => Object.is(item, second[at]));
  }
  const isPlain = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' &&
    value !== null &&
    Object.getPrototypeOf(value) === Object.prototype;
  if (isPlain(first) && isPlain(second)) {
    const keys = Object.keys(first);
    return (
      keys.length === Object.keys(second).length &&
      keys.every((key) => Object.is(first[key], second[key]))
    );
  }
  return false;
}

function keyOfColumn(column: ReactNode[], columnIndex: number): string | number {
  const first = column[0];
  const hasKey = typeof first === 'object' && first !== null && 'key' in first;
  return hasKey && typeof first.key === 'string' ? first.key : columnIndex;
}

function chunk<Item>(items: Item[], size: number): Item[][] {
  const groups: Item[][] = [];
  for (let start = 0; start < items.length; start += size)
    groups.push(items.slice(start, start + size));
  return groups;
}

export function AbSlider({
  options,
  label,
  rows = DEFAULT_ROWS,
  classNames = {},
  onReady,
  onChange,
  onActiveChange,
  onMove,
  enabled = true,
  itemCount,
  renderItem,
  windowSize = VIRTUAL_DEFAULTS.windowSize,
  minItems = windowSize + VIRTUAL_DEFAULTS.extraItems,
  children,
}: AbSliderProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const sliderRef = useRef<Slider | null>(null);
  const keptIndexRef = useRef<number | undefined>(undefined);
  const handlersRef = useRef({ onReady, onChange, onActiveChange, onMove });
  const [stableOptions, setStableOptions] = useState(options);
  if (!isSameOptions(stableOptions, options)) setStableOptions(options);

  useLayoutEffect(() => {
    handlersRef.current = { onReady, onChange, onActiveChange, onMove };
  });

  const hasItems = itemCount !== undefined && renderItem !== undefined;
  const isVirtual = hasItems && isVirtualActive(itemCount, windowSize, minItems);
  const keptItemRef = useRef<number | undefined>(undefined);
  const [slideItems, setSlideItems] = useState<number[]>([]);

  const items: ReactNode[] = hasItems
    ? Array.from({ length: isVirtual ? windowSize : itemCount }, (_, at) => (
        <Fragment key={at}>{renderItem(isVirtual ? (slideItems[at] ?? at) : at)}</Fragment>
      ))
    : Children.toArray(children);
  const columnSize = Math.max(DEFAULT_ROWS, Math.floor(rows));
  const columns = chunk(items, columnSize);
  const columnCount = columns.length;
  const previousColumnCountRef = useRef<number | null>(null);
  const hasRows = columnSize > DEFAULT_ROWS;

  useEffect(() => {
    const root = rootRef.current;
    if (!enabled || !root) return undefined;
    let isLive = false;
    const showItem = (slide: HTMLElement, itemIndex: number) => {
      const slideAt = Array.from(slide.parentElement?.children ?? []).indexOf(slide);
      const apply = () =>
        setSlideItems((previous) => {
          if (previous[slideAt] === itemIndex) return previous;
          const next = [...previous];
          next[slideAt] = itemIndex;
          return next;
        });
      // Once live, the content must be in the DOM before the slider paints a moved window.
      if (isLive) flushSync(apply);
      else apply();
    };
    const virtualPlugin = hasItems
      ? new VirtualSlidesPlugin({
          windowSize,
          itemCount,
          minItems,
          ...(keptItemRef.current === undefined ? {} : { initialItem: keptItemRef.current }),
          renderItem: showItem,
        })
      : undefined;
    const slider = createSlider(root, {
      ...stableOptions,
      initialIndex: keptIndexRef.current ?? stableOptions?.initialIndex,
      ...(virtualPlugin ? { plugins: [...(stableOptions?.plugins ?? []), virtualPlugin] } : {}),
    } as SliderOptions);
    isLive = true;
    sliderRef.current = slider;
    const unsubscribers = [
      slider.on('change', (payload) => handlersRef.current.onChange?.(payload)),
      slider.on('activeChange', (payload) => handlersRef.current.onActiveChange?.(payload)),
      slider.on('move', (payload) => handlersRef.current.onMove?.(payload)),
    ];
    if (virtualPlugin) handlersRef.current.onReady?.(slider, virtualPlugin);
    else handlersRef.current.onReady?.(slider);
    return () => {
      keptIndexRef.current = virtualPlugin?.isVirtual ? undefined : slider.state.index;
      keptItemRef.current = virtualPlugin?.isVirtual ? virtualPlugin.itemIndex : undefined;
      unsubscribers.forEach((unsubscribe) => unsubscribe());
      slider.destroy();
      sliderRef.current = null;
    };
  }, [enabled, stableOptions, hasItems, itemCount, windowSize, minItems]);

  useEffect(() => {
    if (!enabled) keptIndexRef.current = undefined;
  }, [enabled]);

  useEffect(() => {
    const previousCount = previousColumnCountRef.current;
    previousColumnCountRef.current = columnCount;
    if (previousCount !== null && previousCount !== columnCount) sliderRef.current?.refresh();
  }, [columnCount, previousColumnCountRef]);

  if (!enabled) {
    return (
      <div className={joinClasses(SLIDER_CLASS.inactive, classNames.inactive, classNames.root)}>
        {children}
      </div>
    );
  }

  return (
    <div ref={rootRef} className={classNames.root} aria-label={label}>
      <div className={classNames.track}>
        {columns.map((column, columnIndex) => (
          <div
            key={keyOfColumn(column, columnIndex)}
            className={joinClasses(
              classNames.slide,
              hasRows ? SLIDER_CLASS.column : undefined,
              hasRows ? classNames.column : undefined,
            )}
          >
            {column}
          </div>
        ))}
      </div>
    </div>
  );
}
