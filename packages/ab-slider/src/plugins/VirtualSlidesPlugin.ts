import {
  fillLabel,
  shortestLoopStep,
  wrapIndex,
  type Slider,
  type SliderEventMap,
  type SliderPlugin,
} from '../engine';

export interface VirtualSlidesOptions {
  /** Slide elements that exist; the caller supplies exactly this many (AS-27). */
  windowSize?: number;
  /** Items the slider shows through the window. */
  itemCount: number;
  /** Fewer items than this render as normal slides and the plugin does nothing. */
  minItems?: number;
  /** Item shown first. */
  initialItem?: number;
  /** Fills `slideElement` with the item; called again only when a slide's item changes. */
  renderItem: (slideElement: HTMLElement, itemIndex: number) => void;
}

export const VIRTUAL_DEFAULTS = {
  windowSize: 10,
  /** `minItems` is `windowSize` plus this many. */
  extraItems: 4,
} as const;

/** A bounded window is moved to the middle once the selection is within this share of an end. */
const EDGE_SHARE = 1 / 3;
const JUMP_OPTIONS = { durationS: 0 } as const;

export function isVirtualActive(
  itemCount: number,
  windowSize: number = VIRTUAL_DEFAULTS.windowSize,
  minItems: number = windowSize + VIRTUAL_DEFAULTS.extraItems,
): boolean {
  return itemCount >= minItems && itemCount > windowSize;
}

export interface SlideItemsInput {
  windowSize: number;
  itemCount: number;
  /** Selected item. */
  itemIndex: number;
  /** Selected slide element's index. */
  selectedSlide: number;
  isLoop: boolean;
}

/**
 * Item of every slide element. Loop: a slide shows the item its shortest distance round the window
 * from the selected slide away from `itemIndex`, wrapped over `itemCount`. Bounded: the window is
 * `windowSize` consecutive items, so slide `k` shows `itemIndex - selectedSlide + k`.
 */
export function itemsOfSlides({
  windowSize,
  itemCount,
  itemIndex,
  selectedSlide,
  isLoop,
}: SlideItemsInput): number[] {
  return Array.from({ length: windowSize }, (_, slide) =>
    isLoop
      ? wrapIndex(itemIndex + shortestLoopStep(selectedSlide, slide, windowSize), itemCount)
      : itemIndex - selectedSlide + slide,
  );
}

/** Bounded: the slide to select so that `itemIndex` sits mid-window without leaving `0..itemCount-1`. */
function centeredSlide(itemIndex: number, windowSize: number, itemCount: number): number {
  const lastStart = itemCount - windowSize;
  const start = Math.min(Math.max(itemIndex - Math.floor(windowSize / 2), 0), lastStart);
  return itemIndex - start;
}

export class VirtualSlidesPlugin implements SliderPlugin {
  private readonly windowSize: number;
  private readonly itemCount: number;
  private readonly minItems: number;
  private readonly initialItem: number;
  private readonly renderItem: VirtualSlidesOptions['renderItem'];
  private slider: Slider | undefined;
  private isOn = false;
  private isJumping = false;
  private selectedItem = 0;
  private shownItems: number[] = [];
  private stopListening: Array<() => void> = [];

  constructor(options: VirtualSlidesOptions) {
    this.windowSize = options.windowSize ?? VIRTUAL_DEFAULTS.windowSize;
    this.itemCount = options.itemCount;
    this.minItems = options.minItems ?? this.windowSize + VIRTUAL_DEFAULTS.extraItems;
    this.initialItem = options.initialItem ?? 0;
    this.renderItem = options.renderItem;
  }

  /** Selected item; the selected slide when there are too few items to be virtual. */
  get itemIndex(): number {
    return this.isOn ? this.selectedItem : (this.slider?.state.index ?? 0);
  }

  get isVirtual(): boolean {
    return this.isOn;
  }

  afterSetup(slider: Slider): void {
    this.slider = slider;
    if (!isVirtualActive(this.itemCount, this.windowSize, this.minItems)) return;
    if (slider.slides.length !== this.windowSize) {
      console.warn(
        `ab-slider: VirtualSlidesPlugin needs ${this.windowSize} slides (\`windowSize\`), found ${slider.slides.length}; doing nothing.`,
      );
      return;
    }
    this.isOn = true;
    this.selectedItem = Math.min(Math.max(this.initialItem, 0), this.itemCount - 1);
    this.stopListening = [
      slider.on('change', (payload) => this.follow(payload)),
      slider.on('move', ({ motion }) => {
        if (motion === 'idle') this.recenter();
      }),
    ];
    if (this.isLoopMode) this.fill();
    else this.jumpTo(centeredSlide(this.selectedItem, this.windowSize, this.itemCount));
  }

  /** Shows `itemIndex`: slides to it when its slide is in the window, else moves the window first. */
  slideToItem(itemIndex: number): void {
    const slider = this.slider;
    if (!slider) return;
    if (!this.isOn) {
      slider.slideTo(itemIndex);
      return;
    }
    if (this.isLoopMode) {
      const target = wrapIndex(itemIndex, this.itemCount);
      const step = shortestLoopStep(this.selectedItem, target, this.itemCount);
      if (Math.abs(step) < this.windowSize / 2) {
        slider.slideTo(slider.state.index + step);
        return;
      }
      this.selectedItem = target;
      this.fill();
      return;
    }
    const target = Math.min(Math.max(itemIndex, 0), this.itemCount - 1);
    const slide = slider.state.index + target - this.selectedItem;
    if (slide >= 0 && slide < this.windowSize) {
      slider.slideTo(slide);
      return;
    }
    this.selectedItem = target;
    this.jumpTo(centeredSlide(target, this.windowSize, this.itemCount));
  }

  destroy(): void {
    this.stopListening.forEach((stop) => stop());
    this.stopListening = [];
    this.isOn = false;
    this.slider = undefined;
  }

  private get isLoopMode(): boolean {
    return this.slider?.settings.isLoop ?? false;
  }

  private follow({ index, previousIndex }: SliderEventMap['change']): void {
    if (this.isJumping) return;
    const step = this.isLoopMode
      ? shortestLoopStep(previousIndex, index, this.windowSize)
      : index - previousIndex;
    this.selectedItem = this.isLoopMode
      ? wrapIndex(this.selectedItem + step, this.itemCount)
      : this.selectedItem + step;
    this.fill();
  }

  /** Bounded: once the motion is idle near an end of the window, moves the window to the middle. */
  private recenter(): void {
    const slider = this.slider;
    if (!slider || !this.isOn || this.isLoopMode || this.isJumping) return;
    const edge = Math.floor(this.windowSize * EDGE_SHARE);
    const slide = slider.state.index;
    const isNearEdge = slide < edge || slide > this.windowSize - 1 - edge;
    const target = centeredSlide(this.selectedItem, this.windowSize, this.itemCount);
    if (isNearEdge && target !== slide) this.jumpTo(target);
  }

  /** Selects `slide` with no motion, then fills for where the slider really is; the jump is not an item step. */
  private jumpTo(slide: number): void {
    const slider = this.slider;
    if (!slider) return;
    this.isJumping = true;
    try {
      slider.slideTo(slide, JUMP_OPTIONS);
    } finally {
      this.isJumping = false;
    }
    this.fill();
  }

  private fill(): void {
    this.fillFor(this.slider?.state.index ?? 0);
  }

  private fillFor(selectedSlide: number): void {
    const slider = this.slider;
    if (!slider) return;
    const items = itemsOfSlides({
      windowSize: this.windowSize,
      itemCount: this.itemCount,
      itemIndex: this.selectedItem,
      selectedSlide,
      isLoop: this.isLoopMode,
    });
    items.forEach((item, slide) => {
      if (this.shownItems[slide] === item) return;
      this.shownItems[slide] = item;
      const element = slider.slides[slide];
      if (!element) return;
      // The place in the whole list, not in the window of slide elements (AS-42).
      element.setAttribute(
        'aria-label',
        fillLabel(slider.settings.labels.slideOf, { n: item + 1, count: this.itemCount }),
      );
      this.renderItem(element, item);
    });
  }
}
