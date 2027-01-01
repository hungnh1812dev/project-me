---
flow: ab-slider
replaces:
summary: AbSlider, a shared slider package rebuilt from the untracked reference in packages/referrence - a framework-agnostic GSAP engine (loop, align, direction, drag and throw, wheel, keys, fill edges, inactive when not filled), effect plugins (coverflow, focus, spring, stack, top card), virtual slides for long lists, and a React layer with dots, counter, progress rings and autoplay; GSAP from the public npm package only
---

# AbSlider: spec

Part of the [project spec](../../../SPEC.md). Flow `ab-slider`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

Source request (user 2026-12-19, verbatim): "dựa vào thư mục referrence trong packacges hãy viết lại một slider mới thành một package với tên AbSlider. Mục tiêu dùng GSap bảng free có thể chạy được đủ hiết tất cả các tính năng, fix các lỗi đang tồn động, sửa các chỗ nào chưa hợp lý, đổi cấu trúc cây thư mục và tên file để dễ đọc hiểu hơn".

## Behaviour

An app renders a root element with a track and its slides (or the React `AbSlider` component). The engine measures the slides, moves them with one GSAP timeline, and lets the visitor change slides by drag or swipe (with throw and snap), by the wheel or trackpad, by the arrow keys after keyboard focus, or by the controls (dots, counter, progress rings, autoplay). It works in loop or bounded mode, aligned start, center or end, horizontal or vertical. When the slides do not fill the viewport it turns itself inactive. Plugins hook into its frame update to draw effects, or take over movement. Every feature of the reference (`packages/referrence/src`, untracked) is kept; the known defects (AS-40) are fixed; names, folders and files are renamed for reading (AS-41). The package decision is D35 below.

## Requirements

New requirements of this flow go here with ids `AS-<n>`. Retired ids are never reused.

### Package

- **AS-1 Package (Q-AS1, Q-AS2).** Workspace package `@abyss/ab-slider` in `packages/ab-slider`, private, ESM with `.d.ts`, built with tsup like form-commons. Entry points: `.` the engine and the plugins, with no React import; `./react` the React component, hooks and controls; `./styles.css` the styles (AS-37). React and react-dom `^19` are peer dependencies used only by `./react`, which also exports the controls and `ImageGallery` (module `gallery`, richtext RT-7).
- **AS-2 GSAP, public package only (Q-AS4, Q-AS5).** The only runtime dependency is `gsap` from the public npm registry (3.15.x, the standard no-charge license), as a peer dependency, and a dev dependency for the package's tests and playground; the first app that uses the slider adds it as its own dependency. The package uses only what that package ships: the core, `Draggable`, `InertiaPlugin` (release throw) and `CustomEase` (spring curve). Nothing needs a GSAP account, a private registry or an auth token. No `lodash`, `classnames`, `sass` or `@webfac/*` package.
- **AS-3 Safe to import on the server.** Importing any entry point in a Next.js server component or Node process touches no `window` or `document` and registers nothing. GSAP plugins are registered once, when the first slider is created in a browser. The `./react` entry is a client module.
- **AS-4 Own version.** The package starts at `0.1.0` and keeps its own version (`docs/global/FLOW.md` "Versions and change log" point 1).

### Markup and layout

- **AS-5 Structure.** A root element, one track element as its direct child, the slides as the track's direct children. The engine takes the root element and finds the track and slides from it, never through a document-wide query or a generated id. Class names in AS-41.
- **AS-6 Equal slide size.** Every slide has the same size along the slider's direction; the engine measures the first slide. Slides of different sizes are out of scope.
- **AS-7 Inactive when not filled.** When the slides' total length is shorter than the root's length plus `fillMarginPx`, the slider is inactive: slides sit in their natural order placed by `align`, drag, wheel and keys do nothing, the root gets the inactive class, and `activeChange` fires. It turns active again when a resize makes the slides fill the root.
- **AS-8 Resize.** The engine watches the root's size and recomputes after a change along its direction, debounced (named constant, 200 ms), keeping the selected slide in place.

### Options

- **AS-9 Options and defaults.** Every option is optional:

  | Option (old name)                                   | Default            | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
  | --------------------------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `initialIndex` (`initialSlide`)                     | `0`                | Slide selected at start; a value outside `0..count-1` is clamped                                                                                                                                                                                                                                                                                                                                                                                                 |
  | `loop`                                              | `true`             | Endless loop; `false` stops at the first and last slide                                                                                                                                                                                                                                                                                                                                                                                                          |
  | `fillEdges` (`alwaysFill`)                          | `false`            | Bounded mode only: the first and last slide never leave empty space at the edge                                                                                                                                                                                                                                                                                                                                                                                  |
  | `align`                                             | `"start"`          | Where the selected slide sits: `start`, `center`, `end`                                                                                                                                                                                                                                                                                                                                                                                                          |
  | `direction`                                         | `"horizontal"`     | `horizontal` or `vertical`                                                                                                                                                                                                                                                                                                                                                                                                                                       |
  | `draggable` (`dragable`)                            | `true`             | Drag and swipe on                                                                                                                                                                                                                                                                                                                                                                                                                                                |
  | `dragArea`                                          | the root           | Element that starts a drag                                                                                                                                                                                                                                                                                                                                                                                                                                       |
  | `wheel` (`wheelControl`)                            | `true`             | Wheel and trackpad move one slide per gesture                                                                                                                                                                                                                                                                                                                                                                                                                    |
  | `wheelGapMs` (`wheelScrollDelay`)                   | `40`               | Quiet time that separates two wheel gestures                                                                                                                                                                                                                                                                                                                                                                                                                     |
  | `keyboard`                                          | `true`             | Arrow, Home and End keys (AS-14)                                                                                                                                                                                                                                                                                                                                                                                                                                 |
  | `fillMarginPx` (`checkOffset`)                      | `80`               | Margin of AS-7                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
  | `throwResistance` (`velocityRatio`, `deceleration`) | the reference feel | How far a release throws; one number for the InertiaPlugin resistance                                                                                                                                                                                                                                                                                                                                                                                            |
  | `maxThrowSlides` (`maxSlideThrow`)                  | none               | Most slides one throw may travel                                                                                                                                                                                                                                                                                                                                                                                                                                 |
  | `snapEase`                                          | `"power2.out"`     | Ease of the snap to a slide                                                                                                                                                                                                                                                                                                                                                                                                                                      |
  | `settle`                                            | `"ease"`           | How a move settles on a slide. `ease` tweens with `snapEase` and, after a release, throws by InertiaPlugin. `spring` moves like a critically damped spring: it starts from the present place and speed, never overshoots, is at rest within 1.2 s for one slide, and two quick `slideNext` calls end two slides on; a release settles at most one slide from where the drag began, and in bounded mode the ends give and ease back; reduced motion jumps (AS-15) |
  | `plugins`                                           | `[]`               | Plugin instances (AS-20)                                                                                                                                                                                                                                                                                                                                                                                                                                         |
  | `labels`                                            | English defaults   | Accessible texts (AS-36)                                                                                                                                                                                                                                                                                                                                                                                                                                         |

  `dragOptions` and `offsetMod` are dropped: drag tuning lives in named constants, and the loop swap point is computed. The type rejects `loop: true` with `fillEdges: true`; a JavaScript caller that passes both (or `fillEdges: true` with `loop` left at its default) gets bounded mode and one console warning.

### Movement

- **AS-10 Loop and bounded modes.** Loop: the slides wrap around with no visible jump at any align. Bounded: the first slide cannot go before the start and the last slide cannot go past its end position; with `fillEdges` the last reachable index is `lastIndex` (fewer than `count - 1` when several slides show at once).
- **AS-43 Loop covers the root.** In loop mode every slide is one element (the engine makes no copies, D35); each frame it places every slide at its distance from the selected slot, shifted by whole track lengths (track length = slide count × slide length) into one window, so the selected slide always sits at its `align` place. Whether the root can stay covered depends on the track length against the root length plus one slide length:
  - **Track at least root plus one slide** (for example 3 slides at 50 %, 5 slides at 30 %, 10 slides): no blank strip at either edge in any frame, at rest and while moving (drag, throw, `slideTo`, `slideNext`, `slidePrev`, wheel, keys, controls), at every align and in both directions. A seam of at most 1 px from sub-pixel rounding does not count.
  - **Track shorter than that** (few slides that are large against the root, for example 2 slides at 70 %; still active by AS-7): one slide element cannot be at both edges at once, so a blank strip may show; it is never wider than half of (root + one slide − track) at either edge (2 slides at 70 % of an 870 px root: 130 px), and it is 0 at rest whenever the align leaves room for it (align start and end with 2 slides at 70 % rest with no strip; align center cannot, and rests with the same bound). Loop and the shortest way round (AS-11) stay on; the slider does not switch to bounded mode or go inactive.
  - Each slide's `offset` (AS-16) is its placed distance from the selected slot in slides, so plugins draw a slide where it is placed.
- **AS-11 Go to a slide.** `slideTo(index, { durationS })` (default 1 s, `0` jumps), `slideNext()`, `slidePrev()`. In loop mode it takes the shortest way round, also with two or three slides; in bounded mode it clamps to `0..lastIndex`. With `settle: "spring"` a `durationS` above 0 does not set the length of the move (AS-9).
- **AS-12 Drag and throw.** Mouse, touch and pen drag the slides after 8 px of movement. Releasing throws by the speed at release time (InertiaPlugin) in both directions, capped by `maxThrowSlides`, and snaps to the nearest slide position (with `fillEdges`, to the edge position at the ends). Bounded mode resists past the ends and bounces back on release. A drag past the 8 px threshold does not also fire a click on a link or button inside the slide; a click without a drag does.
- **AS-13 Wheel.** A horizontal slider reacts when the horizontal delta is the larger one, a vertical slider when the vertical delta is; one gesture moves one slide; the page does not scroll along the slider's axis while the pointer is over an active slider, and scrolls normally along the other axis.
- **AS-14 Keys.** While focus is inside an active slider and came from the keyboard: ArrowLeft and ArrowRight (horizontal) or ArrowUp and ArrowDown (vertical) go to the previous and next slide; Home and End go to the first slide and to `lastIndex`. Keys pressed with Ctrl, Alt or Meta, or typed in a field inside a slide, are left alone. Pointer focus does not turn keys on (keeps the reference behaviour).
- **AS-15 Reduced motion.** With `prefers-reduced-motion: reduce`, slide changes from the API, keys, wheel and controls jump with no animation, and autoplay does not start unless the caller starts it (AS-33). Not implemented for the progress rings (AS-32): they still advance the slider under reduced motion, each move a jump.

### State, events and methods

- **AS-16 State.** Read-only: `index` (selected slide), `count`, `lastIndex`, `isActive`, `isAtStart`, `isAtEnd`, `isKeyboardFocused`, and `offsets`, one `offset` per slide: its signed distance from the selected position, in slides, two decimals (old `progress`). `isAtStart` and `isAtEnd` are always `false` in loop mode.
- **AS-17 Events.** `on(event, listener)` returns a function that removes it; `off(event, listener)` too. Events: `change` (selected index changed), `move` (each frame of motion, with the state `dragging`, `moving` or `idle`; `idle` fires once when motion ends), `activeChange`, `resize`, `keyboardFocusChange`. Old names in AS-41.
- **AS-18 Methods.** `createSlider(root, options)` returns a ready slider (no separate `init()` call). `refresh()` re-reads the slides after the content changed and keeps the selected slide when it still exists. `setDraggable(on)`. `destroy()`.
- **AS-19 Destroy.** `destroy()` removes every listener the slider added, cancels a pending resize, kills its tweens, timeline and Draggable, removes the inline styles, attributes and classes it set, and calls each plugin's `destroy`. A second call does nothing. A new slider can be created on the same root afterwards and behaves like the first.

### Plugins

- **AS-20 Plugin interface.** A plugin is an object with optional hooks: `setup`, `afterSetup`, `update` (each frame), `resize`, `dragStart`, `drag`, `release`, `slideTo`, `snapTo`, `destroy`. `drag`, `release`, `slideTo` and `snapTo` return `true` to take over that movement. Each plugin gets its own options through its constructor (`new CoverflowPlugin({ depth: 300 })`); options are never shared between plugins. A plugin never changes the slider's options: when they do not suit it (for example `StackPlugin` with `align: "center"`), it does nothing and logs one console warning naming the option.
- **AS-21 Effect drawing.** Effects work in both directions and set slide styles per frame through reused setters, never by creating a tween per slide per frame. They draw on the slide's first child element, because the engine owns the slide's own transform; a slide without an element child is not drawn.
- **AS-22 Coverflow** (`depth` 200, `stretchX` 50, `stretchY` 0, `rotate` 0, `scale` 0, `opacity` 0; `depth`, `stretchX` and `stretchY` are px as numbers or `%` of the slide length as strings, `rotate` is degrees, `scale` and `opacity` are 0 to 1): depth, offset, rotation, scale and fade by each slide's offset; sets `--ab-coverflow-weight`.
- **AS-23 Focus** (`scale` 0.8, `offset` 0.4, `threshold` 0.5): full size inside `offset`, scales down across `threshold`, `scale` beyond; sets `--ab-focus-weight`; resets when inactive.
- **AS-24 Spring** (`delay` 0.15 s, `durationS` 1.3, `tiltDeg` 6): each slide follows with a stagger from the leading edge and a short tilt, in both directions; one drag moves at most one slide (0.15 slide dragged, or a flick) and the slides do not follow the pointer meanwhile; the duration is an option, not a fixed value.
- **AS-25 Stack** (the reference defaults: `maxStack` 5, `depth` 150, `opacity` 0.15, `stretchX` 0.5, top card `topStretchX` 0.4, `topRotateZ` 10, `topProgress` 0.5, the others 0): cards stacked behind the selected one, the top card leaves with its own offset and rotation; `align` start or end only.
- **AS-26 Top card** (old `TopStackPlugin`; `topStretchX`, `topStretchY`, `topRotateX`, `topRotateY`, `topRotateZ`, `topScale`, all 0, and `topProgress` 1): only the card on top moves and fades; the next card waits under it. Exported like the other plugins.
- **AS-27 Virtual slides (Q-AS6).** For long lists only `windowSize` slide elements (default 10) exist; the slider shows `itemCount` items through them. The caller fills a slide through a render callback (core: `renderItem(slideElement, itemIndex)`; React: `renderItem(itemIndex)`), so the engine never removes, moves or swaps DOM nodes. On when `itemCount >= minItems` (default `windowSize + 4`) and `itemCount > windowSize`, otherwise all items render as normal slides. Bounded and loop modes both work. `itemIndex` (selected item) and `slideToItem(itemIndex)`.

### React

- **AS-28 `AbSlider` component.** Props: `options` (AS-9), `label` (accessible name, AS-42), `rows` (groups children into columns of `rows` items, default 1), `classNames` (`root`, `track`, `slide`, `column`, `inactive`), `onReady(slider, virtual?)`, `onChange`, `onActiveChange`, `onMove`, `itemCount`, `renderItem`, `windowSize`, `minItems` (virtual slides, AS-27), `enabled` (default `true`; `false` renders the children in a plain wrapper with the `inactive` class and no slider). Children keep their own keys. A changed handler prop is used from the next event on, without recreating the slider. A change of the slide count (children, or columns with `rows` above 1) calls `refresh()`; a change of an option value, `itemCount`, `windowSize` or `minItems` recreates the slider, keeping the selected index (the selected item with virtual slides).
- **AS-29 `useSliderState(slider)`.** Returns `index`, `count`, `lastIndex`, `isActive`, `isAtStart`, `isAtEnd`, updated on `change`, `activeChange` and `resize`; `undefined` slider gives the empty state. The dots, counter and rings read state through it.

### Controls

- **AS-30 Dots (old `PaginationDot`).** One button per reachable position `0..lastIndex`; the current one has `aria-current="true"`; click or Enter or Space goes there. Hidden while the slider is inactive (the counter of AS-31 stays shown).
- **AS-31 Counter (old `PaginationNumber`).** Previous and next buttons and `01 / 05` (two-digit padding) between them; `renderCount(index, count)` replaces the text; `arrowIcon` replaces the icon, `arrowStyle` `line` (default) or `chevron`. In bounded mode previous is disabled at the start and next at the end, updated live. The count is `lastIndex + 1`, the same as the dots.
- **AS-32 Progress rings (old `PaginationCircle`).** One ring per reachable position `0..lastIndex` (`radius` 20, `strokeWidth` 3); the selected ring fills over exactly `intervalS` (default 5), then the slider moves next; `fillTwice` (old `playTwice`) fills then empties in the same time. Pauses while `paused`, while hovered (`pauseOnHover`), while pressed (`pauseOnPress`; both off by default), while the tab is hidden and while the slider is inactive; resumes `resumeDelayMs` (default 2000) after the last pause cause ends. `renderRingContent(index, radius, innerRadius)` replaces the default number. Mounting does not move the slider. In bounded mode they stop at `lastIndex`; they are hidden while the slider is inactive.
- **AS-33 Autoplay (old `PaginationAutoPlay`).** Hook `useAutoplay(slider, { intervalS, playing, pauseOnHover, pauseOnFocus })` returns `isPlaying`, `play`, `pause`, `toggle`. It moves next every `intervalS`; any slide change restarts the full interval; a pause keeps the exact remaining milliseconds and the next run uses them once, then full intervals again (built for the hover, focus, hidden-tab and inactive pauses; not implemented for `pause()` and `toggle()`, after which `play()` starts a full interval). Defaults: `intervalS` 5, `playing` `true`, `pauseOnHover` and `pauseOnFocus` `false`. In bounded mode it stops at `lastIndex`. Pauses while the tab is hidden or the slider is inactive.
- **AS-34 Autoplay indicator (old `AutoPlayStatus`).** Shown while the slider has keyboard focus; Space toggles autoplay only while focus is inside that slider (Space on a button, link or field stays theirs); the icon is a render prop `(isPlaying) => ReactNode`; no fixed element id, so several sliders on one page work.
- **AS-35 Control markup.** Every control is a `<button type="button">` with an accessible label; one tab stop per button and no focusable wrapper.
- **AS-36 Labels.** Every visible or accessible text (slider and slide role descriptions, `"{n} of {count}"`, go to slide, previous, next, play, pause) comes from a `labels` option or prop; the English defaults live in one constants module of the package. Apps pass their own copy (web's more-projects slider passes only `previous` and `next`, when it has them).

### Accessibility

- **AS-42 Roles.** The root has `role="region"`, `aria-roledescription` from `labels` (default `carousel`) and `aria-label` from `label`; the root is one tab stop. Each slide has `role="group"`, `aria-roledescription` (default `slide`) and `aria-label` `"{n} of {count}"`; only the selected slide has `aria-current="true"`.

### Styles

- **AS-37 One stylesheet.** `@abyss/ab-slider/styles.css`, plain CSS, built from the package source: layout (track, slides, vertical, 3D), the controls and the image gallery. Colours, radii and durations go through `--ab-slider-*` custom properties whose fallbacks are semantic tokens of form-commons `tokens.css` (D23); no colour literal, not even as a last fallback. The host loads `tokens.css` (or defines those semantic tokens) before `styles.css`; without it a colour falls back to the browser default, by design. The two layout size properties have fixed defaults: `--ab-slider-height`, the height of the slider root in both directions (default 200 px; a vertical slider needs it to have a length to slide along), and `--ab-slider-slide-size`, the length of one slide along the direction, its width when horizontal and its height when vertical (default 100 % of the root).

### Checking it

- **AS-38 Playground.** `pnpm --filter @abyss/ab-slider dev` serves a local page with one section per feature: loop and bounded, each align, both directions, `fillEdges`, the inactive case, each plugin, virtual slides with 1000 items, each control and autoplay, and a destroy-and-create button. It loads styles as a host does (AS-37): form-commons `tokens.css`, then every package stylesheet that `styles.css` joins, in the same order. It is not built into any app and not published.
- **AS-39 Unit tests.** Vitest covers the logic that needs no layout: index wrap and clamp, the shortest loop path, `lastIndex`, snap targets, slide offsets, autoplay remaining time, virtual item mapping, destroy cleanup and listener removal.

### Fixes and renames

- **AS-40 Defects of the reference fixed.** Each one has a test or an acceptance criterion:

  | Id  | Reference defect                                                                                                                                      | Fixed by            |
  | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
  | B1  | `destroy` removes a newly bound wheel handler, so the real one stays and doubles after a re-create                                                    | AS-19               |
  | B2  | the debounced resize is never cancelled and can run after `destroy`                                                                                   | AS-19               |
  | B3  | `destroy` keeps the Draggable, the bounce tween, inline styles, classes, `data-id` and the debug `root.gslider`                                       | AS-19               |
  | B4  | `initialSlide` past the last slide throws                                                                                                             | AS-9                |
  | B5  | only ArrowLeft and ArrowRight, also on a vertical slider; no Home or End                                                                              | AS-14               |
  | B6  | throw speed is averaged from drag start to release (slow drag then flick does not throw); release check reads `pointerX` on a vertical slider         | AS-12               |
  | B7  | Coverflow, Stack and Top stack set only `xPercent`, so they break vertically                                                                          | AS-21               |
  | B8  | effects create a new tween per slide on every frame                                                                                                   | AS-21               |
  | B9  | one `pluginOptions` object is passed to every plugin, so options clash                                                                                | AS-20               |
  | B10 | `TopStackPlugin` is not exported                                                                                                                      | AS-26               |
  | B11 | Spring move is horizontal only and forces 1.3 s                                                                                                       | AS-24               |
  | B12 | Virtual slides remove and swap DOM nodes React owns (unmount errors), and compare nodes with `isEqualNode`                                            | AS-27               |
  | B13 | Stack silently changes `align`; `alwaysFill` silently turns `loop` off                                                                                | AS-9, AS-20         |
  | B14 | counter prev/next disabled state is read at render only (FIXME); counter counts `totalSlide`, dots `endIndex`                                         | AS-29, AS-31        |
  | B15 | controls subscribe once per slider id, so a slide count change is not shown                                                                           | AS-29               |
  | B16 | progress ring finishes at 2/3 of `autoplayTime`; `pauseWhenHover` and `pauseWhenPress` do nothing; 2 s resume delay hard-coded; mount calls `slideTo` | AS-32               |
  | B17 | autoplay rounds the remaining time to whole seconds, can go to 0 or below, and keeps the remainder as the period                                      | AS-33               |
  | B18 | autoplay indicator uses a fixed element id; its `icon` type is wrong                                                                                  | AS-34               |
  | B19 | controls are `span` and `svg` with `tabIndex` inside a focusable wrapper; `aria-current="false"` on every other item; English texts hard-coded        | AS-35, AS-36, AS-42 |
  | B20 | the React wrapper binds `on` listeners once, needs `@webfac/react-hooks`, keys slides by index, and remounts on every children change                 | AS-28               |
  | B21 | the 5-character random id can collide and is used in a document-wide selector                                                                         | AS-5                |
  | B22 | no reduced-motion support                                                                                                                             | AS-15               |
  | B23 | a private Draggable field (`_startPoint`) is patched through module augmentation                                                                      | AS-12               |

- **AS-41 Names.** Old to new (files and folders follow the naming rule, `docs/global/RULES.md` "Naming"; the file map is the plan's):

  | Old                                                                                                         | New                                                                                                     |
  | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
  | `GsapSlider` class, `init()`                                                                                | `Slider` from `createSlider()` (AS-18)                                                                  |
  | `GSlider` component, `GSliderProps`                                                                         | `AbSlider`, `AbSliderProps`                                                                             |
  | `gslider`, `gslider__container`, `gslider__slide`, `gslider__slide-column`                                  | `ab-slider`, `ab-slider__track`, `ab-slider__slide`, `ab-slider__column`                                |
  | `--disable`, `--drag-disabled`, `--start`, `--end`, `-3d`, `-vertical`                                      | `--inactive`, `--drag-off`, `--at-start`, `--at-end`, `--3d`, `--vertical`                              |
  | `selectedSlide`, `totalSlide`, `endIndex`, `enable`, `isStart`, `isEnd`, `visibleFocused`, slide `progress` | `index`, `count`, `lastIndex`, `isActive`, `isAtStart`, `isAtEnd`, `isKeyboardFocused`, slide `offset`  |
  | events `slideChange`, `movingUpdate` (`settle`), `resized`, `focusChange`                                   | `change`, `move` (`idle`), `resize`, `keyboardFocusChange`                                              |
  | plugin hooks `preInit`, `init`, `postInit`, `dragMove`, `dragEnd`                                           | `setup`, `setup` (merged), `afterSetup`, `drag`, `release`                                              |
  | `CoverflowPlugin`, `FocusPlugin`, `SpringMovePlugin`, `StackPlugin`, `TopStackPlugin`, `VirtualSlidePlugin` | `CoverflowPlugin`, `FocusPlugin`, `SpringPlugin`, `StackPlugin`, `TopCardPlugin`, `VirtualSlidesPlugin` |
  | `slideToVSlide`, `selectedVSlide`                                                                           | `slideToItem`, `itemIndex`                                                                              |
  | `PaginationDot`, `PaginationNumber`, `PaginationCircle`, `PaginationAutoPlay`, `AutoPlayStatus`             | `SliderDots`, `SliderCounter`, `SliderProgressRings`, `useAutoplay`, `AutoplayIndicator`                |
  | `paginations/`, `extensions/paginations/auto-play/`, `plugins/`                                             | modules `engine`, `plugins`, `react`, `controls` ([FLOW.md](FLOW.md) "Modules in this flow")            |

## Acceptance

Criteria marked **(unit)** run in the package's Vitest suite. Criteria marked **(browser)** are walked on the playground (AS-38) with the browser tool. Criteria marked **(static)** are checked by reading files, `grep` or a build. Retired criteria keep their number.

1. **(static)** `pnpm --filter @abyss/ab-slider build`, `typecheck` and `lint` pass; `dist/` holds `.`, `./react` and `styles.css`; the manifest's runtime and peer dependencies are only `gsap`, `react`, `react-dom`.
2. **(static)** `grep` finds no `lodash`, `classnames`, `sass`, `@webfac`, `as any`, `@ts-ignore` or colour literal in the package source; no GSAP registry or token in any `.npmrc` or manifest.
3. **(unit)** Importing `.` and `./react` in a Node environment with no `window` throws nothing.
4. **(browser)** Loop, horizontal, each align: drag, throw and wheel through every slide both ways with no visible jump at the wrap; `slideTo` takes the shortest way with 2, 3 and 10 slides.
5. **(browser)** Bounded and `fillEdges`, both directions: the ends resist and bounce back; with `fillEdges` no empty space shows at either end; `isAtStart` and `isAtEnd` and the counter buttons follow.
6. **(browser)** Vertical: drag, throw, wheel, ArrowUp and ArrowDown, Home and End work; each plugin draws correctly.
7. **(browser)** Shrinking the playground section until the slides fit makes the slider inactive (no drag, controls hidden, class on; not implemented for the counter, which stays shown); widening it makes it active again with the same selected slide.
8. **(unit)** `destroy()` leaves the root with no listener, class, inline style or attribute the slider added; a second `destroy()` does nothing; a new `createSlider` on the same root fires `change` once per slide change (not twice).
9. **(unit)** `initialIndex` 99 on 5 slides selects slide 4; `loop: true` with `fillEdges: true` from JavaScript gives bounded mode and one warning.
10. **(browser)** A link inside a slide opens on a plain click and does not open after a drag.
11. **(browser)** Keyboard: Tab into the slider, arrows move it, Space toggles autoplay with the indicator shown; a pointer click into the slider does not turn keys on.
12. **(browser)** With reduced motion emulated, keys and controls jump with no animation and autoplay does not start by itself.
13. **(unit)** Two plugins of the same kind with different options keep their own options; `StackPlugin` with `align: "center"` does nothing, warns once, and the slider's `align` stays `center`.
14. **(browser)** Virtual slides with 1000 items in React: the track holds `windowSize` elements, drag and `slideToItem(500)` show the right item, unmounting the page logs no React error.
15. **(unit)** Autoplay: pausing at 3.2 s of a 5 s interval resumes and moves next after 1.8 s, then every 5 s; a manual slide change restarts the full interval.
16. **(browser)** Progress rings: the ring fills in exactly `intervalS`; hover and press pause it; it resumes after `resumeDelayMs`; mounting does not move the slider.
17. **(browser)** Two sliders on one page with autoplay indicators work independently; the page has no duplicate id.
18. **(static)** Every control is a `button`; texts come from `labels` (no English string literal in a control file outside the defaults module).
19. **(unit)** Changing `AbSlider`'s `onChange` prop calls the new handler on the next change; adding a child calls `refresh()` and keeps the selected slide.
20. **(static)** `.claude/bin/module-index --check` prints nothing; each module of this flow has its doc.
21. **(browser)** Loop, horizontal and vertical, align start, center and end, 3 slides at 50 % and 5 slides at 30 %: per frame of Go to every slide, Next and Prev through two full rounds, a drag and a flick-throw both ways, the slides cover the root with no strip over 1 px; 2 slides at 70 %: no strip at rest at align start and end, and no frame (rest or move, any align) shows a strip wider than the AS-43 bound.
22. **(unit)** The loop placement rule of AS-43: for a track at least root plus one slide, every placed slide start set covers the root at positions sampled every 0.05 slide over two rounds; for a shorter track, the largest strip equals half of (root + one slide − track); the selected slide stays at its align place; each `offset` equals its placed distance in slides.

## Decisions

**D35 AbSlider package (added 2026-12-19, user request; details answered 2026-12-19, Q-AS1 to Q-AS8).** The slider is one shared workspace package, rebuilt from the reference rather than copied.

- A framework-agnostic engine owns measuring, movement, input, state and events; plugins draw effects or take over movement through the hooks of AS-20 only; the React layer and the controls use the engine's public interface and never its internals.
- GSAP comes only from the public npm package; the release throw uses its `InertiaPlugin` instead of hand-written physics (Q-AS4).
- The engine never moves DOM nodes it did not create (AS-27), so React can own the slide content.
- A new effect is a new plugin file in `plugins` and one export; a new control is a new component in `controls` reading `useSliderState`; neither changes the engine.

## Out of scope

- Slides of different sizes along the direction, right-to-left layout, more than one selected slide.
- In the feature that built the package: using AbSlider in an app, and e2e specs. Since then web uses it (about-me AM-4, richtext galleries) and cms-admin uses `ImageGallery` (richtext RT-8).
- Publishing to the npm registry.
- Keeping the reference's public names for old callers (nothing in the repo imports the reference).

## Answered questions

All answered 2026-12-19 by the user ("approve all recommended"):

- **Q-AS1 Package name and folder.** `@abyss/ab-slider` in `packages/ab-slider`, React component `AbSlider` (AS-1).
- **Q-AS2 Framework-agnostic or React only.** Engine and plugins in `.` with no React import, React in `./react` (AS-1, RULES "Must" 1).
- **Q-AS3 The reference folder `packages/referrence`.** Kept untouched until this feature closes, then deleted after the user's yes; nothing imports it (RULES "Must never" 5).
- **Q-AS4 What "GSAP free" allows.** `Draggable`, `InertiaPlugin` and `CustomEase` from the public `gsap` 3.15.x package, standard no-charge license (AS-2, D35).
- **Q-AS5 New dependency.** `gsap` is a peer dependency and a dev dependency of the package (AS-2).
- **Q-AS6 Virtual slides.** Fed by a render callback; the engine never moves DOM nodes (AS-27).
- **Q-AS7 Builder scope.** `packages/ab-slider` joins the ui-builder scope (`project.md` `Scopes:`, kept by the manager).
- **Q-AS8 Consumer and e2e.** No app uses AbSlider in this feature; qc checks it on the package playground (AS-38) with the browser tool ("Out of scope").

## Open questions

None.
