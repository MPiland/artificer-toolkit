DEGRADED: single-context (scoped affordance audit; no isolated sub-agents run, detector run inline after the review)

# Critique: Character Sheet read-only vs interactive cursor, hover and focus affordances (SHEET-1.T3)

Target: apps/web/src/domains/characters/sheet. Scope: cursor, hover, focus only. Reference: DESIGN.md ("play-first", "consistent parsing", focus is teal and reserved for focus/technical state).
Mode: Operate (app UI).

## Before (origin/codex/phase-08-2-convex-cutover)

| Surface                   | Read-only text                                               | Disabled control hover                                                                                                                                      | Overlays (portaled)                                  |
| ------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Sheet shell               | Browser default I-beam over every display value              | Disabled inspector triggers (ability label, Speed, skill, saving throw, panel headings), inventory rows, mobile status actions still tinted on hover/active | Drawers, modals, dropdowns outside the shell: I-beam |
| Real interactive controls | Explicit cursor: pointer (buttons, roll values, rows, chips) | n/a                                                                                                                                                         | Correct                                              |

No readOnly display inputs exist (the two readOnly props are real Mantine checkbox/input state: death saves, pending note form). Only focusable non-input is the preparation list scroll region (tabIndex 0), kept for keyboard scrolling, with focus-visible ring only.

## Findings

- [P1] Text caret over display values: no Sheet-level cursor rule, so the UA text cursor suggested editability. Fixed with one shared `sheetSurface` rule (cursor: default, text stays selectable), applied at the Sheet shell, the shared overlay content style, and the 7 Sheet drawers/modals plus the active-bonus dropdown that did not use it.
- [P2] Hover tint on disabled triggers (hover affordance without an action). Fixed: `:hover:not(:disabled)` / `:active:not(:disabled)` on overview, proficiencies, inventory and mobile status action styles.
- [P3] Focus ring scope: focus-visible rings exist only on real controls; no change needed.

Detector (impeccable detect, sheet dir): 62 advisory design-system-font-size findings and 1 design-system-radius finding (type ramp/radius), unrelated to cursor/hover/focus; out of scope, not changed. Zero cursor/hover/focus findings.

## After

- Display text: cursor default, selectable, not focusable, not an input (proved by sheetSurface.test.tsx).
- Pointer cursor remains only on buttons, links, roll values, rows and chips, which set their own cursor; disabled ones show default and no hover tint.
- Persona check: Sam (keyboard/screen reader) unaffected, focus rings intact; Casey (mobile) unaffected, no hover on touch; Alex: roll values keep the dotted-underline hover as the sole inline affordance.

Questions skipped: fewer than 3 priority issues remained after the fixes.
