# UI rules

Every screen follows these. Build from the shared pieces, so a fix lands everywhere at once.

1. **Brief.** Show only what is needed to do the task. No paragraphs under titles or fields.
2. **Explanations go behind the bulb.** Use `InfoHint`. `PageHeader description` and a long `Field hint` already do. A hint of a word or two, such as "Optional", stays beside the label. Errors and warnings are never hidden.
3. **No plain browser controls.**
   - Dropdown: `Select` (or `<select>`), styled once in `globals.css`. Search inside a long list: `Combobox`.
   - Date: `DateField` (type dd/mm/yyyy or pick). Never `<input type="date">`.
4. **Mac-style glass.** Panes use `.mac-pane`; floating panels use `.ov-glass`; a page opts its cards in with `.mac-page`. Rounded corners, soft shadow, one accent colour.
5. **Compact and grouped.** Related fields share a row from `sm` up; a long form is split into a few `.mac-section` groups; the main button stays in reach (`.mac-actions`).
6. **Waiting.** A button that is working shows three dots in a wave (`Button loading`). Anywhere else use `Dots`. No spinning icons.
7. **Loading.** Every part has its own placeholder, shaped like what will arrive: title, buttons, fields, rows, cards. A new screen adds its line to `SCREENS` in `src/components/skeletons.tsx`. Never a single block or a spinner for a page.
8. **Lined up.** Controls in one bar are capsules (`.mac-control`) of one height; things that belong together share one capsule. Lines between steps are equal (`flex-auto`, not `flex-1`).
9. **Say it once.** No repeated words or numbers. Name an edition with `editionLabel`, which adds the year only if the name lacks it.
10. **Changes are smooth.** A change of the whole screen, such as the language, cross-fades (the View Transitions API, as in `src/i18n/provider.tsx`) and is instant under reduced motion.
11. **Usable.** 44px touch targets, keyboard works, hover effects only under `(hover: hover)`, both languages, dark and light, reduced motion and transparency respected.

## Not moved over yet

`datetime-local` and `time` inputs (timetable, seating, judge codes) are still the browser's own.
