# @abyss/ab-slider

Framework-free slider engine on GSAP, with effect plugins, a React component and controls. Private workspace package, own version (`0.1.0`).

## Entry points

| Import                        | What                                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------------ |
| `@abyss/ab-slider`            | The engine (`createSlider`) and the plugins; no React import                               |
| `@abyss/ab-slider/react`      | The React component, hooks and controls; a client module (`'use client'`)                  |
| `@abyss/ab-slider/styles.css` | Layout, controls and gallery styles; colours come from `--ab-slider-*` properties (tokens) |

Modules (docs in `docs/modules/ab-slider/`): `engine`, `plugins`, `react`, `controls`, `gallery`. `@abyss/ab-slider/react` also exports the controls `SliderDots`, `SliderCounter` and `SliderProgressRings`.

## React

```tsx
import { AbSlider, useSliderState } from '@abyss/ab-slider/react';

import '@abyss/ab-slider/styles.css';

<AbSlider label="Gallery" options={{ loop: true }} rows={1} onChange={({ index }) => save(index)}>
  {items.map((item) => (
    <Card key={item.id} item={item} />
  ))}
</AbSlider>;
```

Props: `options`, `label`, `rows`, `classNames`, `onReady(slider)`, `onChange`, `onActiveChange`, `onMove`, `enabled`, and for virtual slides `itemCount`, `renderItem(itemIndex)`, `windowSize`, `minItems` (with `itemCount` and `renderItem` the children are ignored, and `onReady` also gets `{ itemIndex, slideToItem, isVirtual }`). A new handler is used from the next event; a changed number of children refreshes the slider; a changed option value (plugins and labels compared by item) recreates it and keeps the selected index; `enabled={false}` renders the children in a plain `inactive` wrapper. `useSliderState(slider)` returns `index`, `count`, `lastIndex`, `isActive`, `isAtStart`, `isAtEnd` (the empty state for `undefined`).

### Autoplay

```tsx
import { AutoplayIndicator, useAutoplay } from '@abyss/ab-slider/react';

const [slider, setSlider] = useState<Slider>();
const autoplay = useAutoplay(slider, { intervalS: 5, pauseOnHover: true });

<AbSlider onReady={setSlider}>{slides}</AbSlider>;
<AutoplayIndicator
  slider={slider}
  autoplay={autoplay}
  icon={(isPlaying) => (isPlaying ? <PauseIcon /> : <PlayIcon />)}
/>;
```

`useAutoplay(slider, { intervalS, playing, pauseOnHover, pauseOnFocus })` returns `isPlaying`, `play`, `pause`, `toggle`. It moves next every `intervalS` (default 5), restarts the full interval on any slide change, pauses while the tab is hidden or the slider is inactive, and stops at the last slide in bounded mode. Under reduced motion it stays off until `play()`. `AutoplayIndicator` is a `<button>` shown while the slider has keyboard focus; Space inside that slider toggles it. It takes its texts from `labels` (`play`, `pause`).

### ImageGallery

```tsx
import { ImageGallery } from '@abyss/ab-slider/react';

<ImageGallery
  images={[
    { src: '/a.png', alt: 'A' },
    { src: '/b.png', alt: 'B' },
  ]}
  labels={{ gallery: 'Photos' }}
/>;
```

`images` is a list of `{ src, alt }`: none renders nothing, one a plain image, two a pair of equal columns, three or more the selected image over a thumbnail strip (an `AbSlider` in bounded mode) with previous and next buttons shown only while the strip overflows. `labels` overrides `gallery`, `showImage`, `previousImage` and `nextImage`. Look: `--ab-slider-gallery-gap`, `--ab-slider-gallery-thumb-height` (96px), `--ab-slider-gallery-ratio`, `--ab-slider-gallery-surface`, `--ab-slider-gallery-ring`.

## GSAP

`gsap` (public npm package, standard no-charge license) is a peer dependency; an app that uses the slider adds it (`cms-admin` and `web` do). The package uses the core, `Draggable`, `InertiaPlugin` and `CustomEase` only. No registry setting or token is needed. Importing an entry point touches no `window` or `document`; GSAP plugins register when the first slider is created in a browser.

## Commands

`pnpm --filter @abyss/ab-slider build | test | lint | typecheck | dev`.

`dev` serves the playground (`playground/`, Vite, port 5175) at `http://localhost:5175/playground/index.html`: one section per feature, grouped by module (the engine sections are plain markup with previous, next and go-to buttons and a state readout). It is a local page: not in `files`, not built into `dist`, not published.
