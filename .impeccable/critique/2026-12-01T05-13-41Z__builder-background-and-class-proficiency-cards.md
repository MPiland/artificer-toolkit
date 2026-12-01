---
target: builder background and class proficiency cards
total_score: 26
max_score: 40
na_heuristics:
p0_count: 0
p1_count: 1
target_identity: "file:D:\\dev\\artificer-toolkit\\.claude\\worktrees\\agent-a1f0b7385801dfac3\\builder background and class proficiency cards"
timestamp: 2026-12-01T05-13-41Z
slug: builder-background-and-class-proficiency-cards
---

# Critique: Builder Proficiencies and Starting Equipment cards (BUILDER-2.T1)

**Scope:**

- the Background step's Proficiencies and Starting Equipment cards;
- the Class step's Proficiencies card, mainly the Tools row.

**Sources:**

- Rendered from a temporary Storybook story built from the renderer test harness and `characterBuilderPayloadFixture`.
- Captured with headless Chromium at 1440 and 390 wide, in light and dark.
- Before screenshots: `background-step-grants/*.png`. After screenshots: `background-step-grants/after/*.png`.

**Method:**

- Assessment A: an independent sub-agent design review against DESIGN.md.
- Assessment B: `impeccable detect --json` on the changed markup and CSS returned `[]`, so there were no anti-pattern hits. I also reviewed the screenshots myself.

## Heuristics (0-4)

| #   | Heuristic               | Score  | Note                                                                                                                             |
| --- | ----------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Visibility of status    | 2      | The required mark is a bare "*", and nothing shows how many choices are made                                                     |
| 2   | Match with real world   | 3      | Uses SRD wording ("Choose any 2", "Choose 3 from ...")                                                                           |
| 3   | User control            | 3      | The selects can be cleared                                                                                                       |
| 4   | Consistency             | 2 -> 3 | Before the fix the asterisk was a different colour from Mantine's required asterisk, and the control's name had no group context |
| 5   | Error prevention        | 3      | `maxValues`, unique-option filtering, and read-only disabling                                                                    |
| 6   | Recognition over recall | 2      | The select's placeholder is empty                                                                                                |
| 7   | Flexibility             | 3      | The select is searchable                                                                                                         |
| 8   | Minimalist design       | 2 -> 3 | Before the fix the equipment showed as loose paragraphs                                                                          |
| 9   | Error recovery          | 2      | Not observed in this state                                                                                                       |
| 10  | Help                    | 2      | The note about the Equipment step does not link to it                                                                            |

**Total:** 24/40 before the fixes, 26/40 after.

## Findings

| Sev                            | Finding                                                                                                                     | Disposition                                                                                                                                                                                                                                                                  |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1                             | A proficiency select's accessible name ("Choose 2") had no group context. A screen reader cannot tell Languages from Tools. | **Fixed.** Each group row is now `role="group"` with `aria-labelledby` set to the visible group label, so a screen reader announces "Languages, group … Choose 2, combobox". A renderer test asserts the combobox inside `group "Languages"`.                                |
| P1 (raised by A)               | The Tools instruction lists every option ("Choose 3 from Bagpipes, … Viol"), and the dropdown repeats them.                 | **Kept by design.** BUILDER-2.7 requires the one "Choose N from ..." instruction. Not a defect.                                                                                                                                                                              |
| P1 (raised by A), re-ranked P2 | The empty select has no placeholder.                                                                                        | **Deferred** to future-enhancements. I tried a placeholder, but the shared `AppMultiSelect` field shrinks it to "Ch" (I checked this in an interim capture). Fixing that needs a change to the primitive, and the group label plus the instruction already name the control. |
| P2                             | The Starting Equipment lines were separate paragraphs about 30px apart and were not a list.                                 | **Fixed.** They are now a `ul`/`li` list with a 4px gap. The card is about 30px shorter, and screen readers announce "list, 6 items". A renderer test asserts the listitem.                                                                                                  |
| P2                             | The required "*" used body colour, but Mantine's required asterisk on the same page (Subclass *) is red.                    | **Fixed.** A `requiredMark` style uses `status.danger`. The mark is still `aria-hidden`, and a VisuallyHidden " Required" is still read.                                                                                                                                     |
| P2                             | The Equipment-step note is not a link.                                                                                      | **Deferred.** It needs navigation wiring from the step and is not needed for the acceptance criteria. Logged in future-enhancements.                                                                                                                                         |
| P2                             | On desktop the label column is about 240px for short labels.                                                                | **Deferred.** This is the existing row grid shared with other cards. Logged.                                                                                                                                                                                                 |
| P2                             | In dark mode the tinted summary card is barely different from the feature cards (uncertain).                                | **Deferred.** It belongs to a cross-card surface decision. Logged.                                                                                                                                                                                                           |
| P3                             | Row rhythm is uneven around a select row, and the asterisk sits at the end of a long line.                                  | **Deferred.** Low impact.                                                                                                                                                                                                                                                    |
| P3                             | The mobile floating Back and Next buttons cover content at the fold.                                                        | **Out of scope.** This is the app shell's behaviour, not these cards.                                                                                                                                                                                                        |

## Personas

- **Screen-reader player:** can now tell which group a choice belongs to.
- **Mobile player at the table:** the shorter equipment list scans faster. The cards stack in one column with no horizontal scroll, in light and dark.
