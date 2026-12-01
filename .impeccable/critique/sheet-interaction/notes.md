# Sheet interaction pattern: critique, shape check and browser audit

DEGRADED: single-context. Critique and detector ran in one context (no isolated sub-agents). Questions skipped: autonomous slice run, no user to ask.

Evidence: only "after" screenshots exist. A "before" build of the phase tip was not practical (Storybook needed package builds in this worktree; the slice was already applied). Scratch fixture stories (CharacterSheetFixtureView) were used and deleted before commit. Light and dark were both rendered (dark confirmed on Actions, light elsewhere); desktop 1280, phone 375 and 390.

## Shape check (what the pattern must guarantee)

- One card, one primary action; a stretched hit area; one hover and one focus state on the card.
- Nested controls (roll, stepper, Cast) are separate buttons above the stretch with their own focus ring.
- Touch: every target at least 44 x 44 CSS px at `(pointer: coarse)`.
- Scroll regions inside a stretched card must stay scrollable.

## Findings

| #   | Sev | Finding                                                                                                                                                              | Status                                                                                                                                                                                                                                  |
| --- | --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | P1  | Nested roll buttons were 19 to 31 px wide at 375 px touch (height already 44)                                                                                        | Fixed: `rollValue` coarse `minWidth: 44px`, centered (`dice/dice.css.ts`)                                                                                                                                                               |
| 2   | P1  | Skills heading button 62 x 24 on touch                                                                                                                               | Fixed: `panelHeadingTrigger` coarse `minHeight: 44px` (`overview/overview.css.ts`)                                                                                                                                                      |
| 3   | P1  | Proficiencies card inner list does not wheel-scroll at 1200 px and wider: the stretched `::after` is the hit target over the list (scrollTop stayed 0 after a wheel) | Fixed: list sits above the stretch (`position: relative; z-index: 1`), clicks on it open the panel, card hover state follows the list (`overview/proficiencies.css.ts`, `CharacterSheetOverview.tsx`); wheel now scrolls (scrollTop 48) |
| 4   | P2  | Skills table header cells (PROF. / MOD. / TOTAL) touch each other at 375 px; header type larger than rows                                                            | Deferred                                                                                                                                                                                                                                |
| 5   | P2  | Text inside stretched cards cannot be selected (button content plus overlay); inherent to the pattern                                                                | Deferred                                                                                                                                                                                                                                |
| 6   | P2  | Actions filter chip "All" is 40 x 44 on touch; Spells search input is 36 px tall on touch                                                                            | Deferred                                                                                                                                                                                                                                |
| 7   | P2  | Hero "Change portrait" control 24 x 24 on touch (outside the pattern)                                                                                                | Deferred                                                                                                                                                                                                                                |
| 8   | P2  | Phone fixture ignores `initialTab`, so the Features tab was not captured on phone; the badge removal is verified by the diff only                                    | Deferred                                                                                                                                                                                                                                |

## Browser audit (AC SHEET-1.8)

Method: DOM measurement per interactive element; for a stretched primary the hit area is its card. Touch size measured at 375 and 390 px with `(pointer: coarse)` true.

| Target                                      | Action                  | Hit area (touch)               | Hover                                    | Focus     | 44 px                   |
| ------------------------------------------- | ----------------------- | ------------------------------ | ---------------------------------------- | --------- | ----------------------- |
| Ability card (6)                            | Opens ability inspector | card 123 x 81                  | card recessed background, pointer cursor | card ring | yes                     |
| Ability roll                                | Rolls check             | 44 x 44 (after fix)            | own hover, above stretch                 | own ring  | yes (was 25 to 31 wide) |
| Saving throw card / roll                    | Inspect / roll          | card; roll 44 x 44 (after fix) | as above                                 | as above  | yes                     |
| Skill row / roll                            | Opens skill / rolls     | row; roll 44 x 44 (after fix)  | as above                                 | as above  | yes                     |
| Skills heading                              | Opens Skills panel      | 44 high (after fix)            | recessed                                 | ring      | yes                     |
| Senses, Proficiencies, Defenses cards       | Open panel              | whole card                     | card recessed                            | card ring | yes                     |
| Vitals, Initiative, Spell rows, Action rows | Open / roll / cast      | card or row; nested at 44      | as above                                 | as above  | yes                     |
| Filter chip "All", Spells search            | Filter                  | 40 x 44, 363 x 36              | n/a                                      | n/a       | no (P2)                 |
| Change portrait                             | Edit portrait           | 24 x 24                        | n/a                                      | n/a       | no (P2)                 |

Other checks:

- Keyboard (real Tab presses, desktop): Tab reaches the ability card (card ring shows, `:focus-visible` true), then its nested roll (own ring, card ring off), then the next card. Same for Dexterity and Constitution.
- Wheel over the Proficiencies inner list at 1280 px: before the fix scrollTop stayed 0 (button was the hit target); after, 48.
- Text selection: double click on card text selects nothing (P2 #5).
- `:has()` and `@layer`: card hover and focus rules apply (computed recessed background on hover, ring box-shadow on focus); `position: relative` on roll buttons wins from the `app` layer.
- No horizontal page scroll at 375 or 390 px.
