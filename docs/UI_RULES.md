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
8. **Lined up.** Controls in one bar are capsules (`.mac-control`) of one height; things that belong together share one capsule. Wizard steps use `Stepper`: a journey path of stops with the current one in gold and a slow ripple that rests while a field has focus, then a short friendly heading for the step and one card for its form. Optional fields stay closed on a first fill. A page's sticky buttons sit in a full-width `.mac-actions` bar.
9. **Say it once.** No repeated words or numbers. Name an edition with `editionLabel`, which adds the year only if the name lacks it.
10. **Changes are smooth.** A change of the whole screen, such as the language, cross-fades (the View Transitions API, as in `src/i18n/provider.tsx`) and is instant under reduced motion.
11. **Usable.** 44px touch targets, keyboard works, hover effects only under `(hover: hover)`, both languages, dark and light, reduced motion and transparency respected.
12. **Good first impression.** Calm and even: equal tiles side by side, aligned edges, generous and regular spacing, one main button per view. Nothing overlaps, is cut off or is left ragged. Look at every changed screen on a phone and a desktop before release.

## Pop-ups

Use `Dialog` or `Sheet`; they give the look, so do not restyle one screen on its own.

- **Three layers:** title bar, a softly tinted body, a button bar. The buttons never cover content.
- **Outside:** glass rim, the same soft wash on title and button bars, accent mark by the title, blurred backdrop. All from `overlay.css`.
- **Buttons** go in the `footer` prop. A form that owns its submit button puts it in a `.mac-actions` row.
- **Groups** are `.mac-section` white cards with a short title. One subject each.
- **Long text** fields are full width in their column, never a box so small it needs its own scrollbar.
- **Search fields** that fill a whole row show focus with the row's underline, not a box around the text.
- **Pictures** use `ImageField`: a tile with a large preview in the shape it will be shown, buttons under it.

## Not moved over yet

`datetime-local` and `time` inputs (timetable, seating, judge codes) are still the browser's own.

**Required fields** carry a red star after the label: pass `required` to `Field`. Optional fields carry nothing extra.

**No dots.** No dot separators (use a comma or a new line) and no dotted lines.

**Pop-up messages** appear top right, under the top bar (full width on phones): a glass card with a coloured icon badge and a close button (`src/styles/toast.css`).

**Locked choices** are shown, not hidden: greyed, not clickable, with a lock line saying why. The server enforces the same lock (`api/src/domain/locks.rs`).
