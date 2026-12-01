---
target: Builder Abilities & HP hit point summary
total_score: 23
max_score: 36
na_heuristics: 9
p0_count: 0
p1_count: 1
target_identity: "file:D:\\dev\\artificer-toolkit\\.claude\\worktrees\\agent-a5731d27646eb8959\\apps\\web\\src\\domains\\characters\\builder\\steps\\abilities\\CharacterHitpointProgression.tsx"
target_fingerprint: 'sha256:2082815f09a870f051ea47e796b2ade829e37c4c0143040ccd628e54346128fb'
target_path: "D:\\dev\\artificer-toolkit\\.claude\\worktrees\\agent-a5731d27646eb8959\\apps\\web\\src\\domains\\characters\\builder\\steps\\abilities\\CharacterHitpointProgression.tsx"
timestamp: 2026-12-01T04-21-57Z
slug: bilities-characterhitpointprogression-tsx-27a11ced
---

Method: dual-agent (A: a2dc300bfd49edf77 · B: a0b60292cedced681). Browser overlay injection skipped: the in-app browser cannot register the stories' MSW worker. Evidence is the headless Playwright screenshots and cursor probe.

## Design health (Assessment A, on the first redesign)

| #         | Heuristic                   | Score     | Key issue                                                       |
| --------- | --------------------------- | --------- | --------------------------------------------------------------- |
| 1         | Visibility of system status | 2         | Unrolled manual levels counted toward Maximum HP with no signal |
| 2         | Match with real world       | 3         | 5e wording (d10 maximum/average/roll) is clear                  |
| 3         | User control                | 3         | A roll cannot be cleared once entered                           |
| 4         | Consistency                 | 3         | Literal type sizes and weights off the token ramp               |
| 5         | Error prevention            | 3         | Roll clamped to 1..die                                          |
| 6         | Recognition vs recall       | 2         | Die part + modifier = gain is implicit                          |
| 7         | Flexibility                 | 2         | Read-mostly summary                                             |
| 8         | Minimalist design           | 3         | Spare; some per-row repetition                                  |
| 9         | Error recovery              | n/a       | No error states                                                 |
| 10        | Help                        | 2         | Nothing explains why level 1 is maximum                         |
| **Total** |                             | **23/36** | Good (64%), borderline Acceptable                               |

## Design specificity

Clean, utilitarian operate-mode ledger. It meets the brief: no hover, caret or pointer on read-only rows (Playwright probe: no non-auto cursor, contentEditable or tab stop outside the roll inputs). Detector: 0 findings on the component. 1 advisory on the folder: a 0.875rem literal off the DESIGN.md ramp.

## Priority issues and resolution

- [P1] Unrolled manual levels silently counted in Maximum HP. FIXED: the header shows "N levels not rolled" next to the total; tested.
- [P2] Modifiers did not align across rows (centered/auto column drift). FIXED: the breakdown is a two-column grid with an 11rem die column, and the gain column has a 4.5rem minimum.
- [P2] Flat heading tiers and literal type values. FIXED: Maximum HP uses the heading token, the class header and labels use the label token, and the level caption uses the caption token. The panel gap went from 14 to 18px.
- [P2] The roll input was under 44px on mobile, had a vague "Roll" placeholder and no numeric keyboard. FIXED: 44px minimum height at 560px and below, `inputMode="numeric"`, and the placeholder shows the range ("1–10").
- [P3] "Hit die unavailable" repeats per row, and the empty state has no action. DEFERRED: it is rare (missing class data), and the empty state belongs to the step's own navigation.

## Not taken

- An explicit `+`/`=` arithmetic or a column header row. The three-part row (die part, modifier, gain) is readable after alignment, and headers add chrome (Space Must Earn Itself).
- An em dash for an unrolled gain. It would make the visible rows disagree with the stored total, which the rules capability owns.
- The dark-mode placeholder contrast is the global Mantine input theme, which is outside this component.

## Evidence

before-_, after-_ (first redesign) and polished-* (after the critique fixes) PNGs in this folder: 3 stories × desktop 900 / mobile 390 × light/dark.
