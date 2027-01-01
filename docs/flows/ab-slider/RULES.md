# AbSlider: rules

Part of the [project spec](../../../SPEC.md). Flow `ab-slider`: [SPEC.md](SPEC.md) · [FLOW.md](FLOW.md) · [RULES.md](RULES.md).

Rules of this flow only. Rules it shares with other flows are in the files under "Also follows"; read them too. A decision id (`D..`) is indexed in [DECISIONS.md](../../global/DECISIONS.md).

## Must

1. Keep dependencies one way: `plugins` uses `engine`; `react` uses `engine` and, for virtual slides, `VirtualSlidesPlugin` of `plugins` (AS-27); `controls` uses `react` and `engine`; `gallery` (`ImageGallery`, richtext RT-7, D38) uses `react` and `engine`, never `controls` or `plugins`; `engine` imports none of them. `engine` and `plugins` never import React (AS-1, D35).
2. Use the engine only through its public interface: plugins through the hooks of AS-20, the React layer and controls through `Slider`'s methods, state and events, and the dots, counter and rings read the slider state through `useSliderState` (AS-29); keyboard focus and the autoplay pause checks come from `slider.state` and the events.
3. Take GSAP and its plugins only from the public `gsap` package, and register them once, in the browser, when the first slider is created (AS-2, AS-3).
4. Undo in `destroy()` everything the slider or a plugin added: listeners, pending timers, tweens, the Draggable, inline styles, attributes and classes (AS-19).
5. Make every effect work in both directions and draw it through reused setters (AS-21).
6. Put every number that tunes behaviour (drag threshold, debounce, resume delay, default sizes) in a named constant or a documented option default, and every text in `labels` with defaults in the one constants module (AS-36); colours only through `--ab-slider-*` properties with semantic-token fallbacks (AS-37, D23).
7. Make every control a `<button type="button">` with a label, one tab stop each (AS-35).

## Must never

1. Remove, move, swap or replace a DOM node the slider did not create (AS-27, D35).
2. Change the caller's options from the engine or a plugin; an unsuited plugin does nothing and warns once (AS-20).
3. Touch `window` or `document` at import time (AS-3).
4. Patch GSAP internals or private fields (AS-40 B23), or silence a type error with an escape hatch.
5. Import from `packages/referrence` or copy its file layout (AS-41).

## Also follows

- [global/RULES.md](../../global/RULES.md): naming (ADR 0008), constants and literals, design tokens (D23), versions (point 2).
- [apps/web/RULES.md](../../apps/web/RULES.md) and [apps/cms-admin/RULES.md](../../apps/cms-admin/RULES.md) for the parts that use AbSlider in that app (about-me AM-4, richtext RT-8, RT-9).
