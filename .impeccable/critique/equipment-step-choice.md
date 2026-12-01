---
target: builder equipment step, starting equipment or starting gold choice
total_score: 31
max_score: 40
p0_count: 0
p1_count: 0
timestamp: 2026-12-01
slug: equipment-step-choice
---

# Critique: Starting equipment or starting gold (BUILDER-2.10)

**Sources:** the permanent story `Domains/Characters/Builder/Starting equipment or gold` (states Undecided, Equipment, Gold, PackageOnly), captured with headless Chromium at 1440 and 390 wide in light and dark. Screenshots are the `*.png` files in `equipment-step-choice/`.

**Shape (brief):** an either/or decision with two plain, side-by-side options and nothing preselected. Item choices or the gold roll appear only after a pick. A class without starting gold shows only its package. The gold formula is read from class data.

## Findings

| Sev | Finding                                                                         | Disposition                                                                                                                                                                                       |
| --- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P2  | The picked card was barely distinguishable from the unpicked one (border only). | **Fixed.** The picked card now uses the accent soft background and accent border (`startingChoiceCard`).                                                                                          |
| P2  | In dark mode the unchecked radio ring is faint against the card.                | **Deferred.** The card edges and the label carry the choice and the control has an accessible name. Mantine's indicator border is styled by its own variable. Logged for the design-system radio. |
| P3  | The helper line ("Pick one. You cannot take both.") is small.                   | **Kept.** It matches the form helper size used across the Builder.                                                                                                                                |

No P0 or P1 findings. Two columns on desktop, one on 390px; no horizontal scroll in light or dark. The undecided state shows nothing below the cards, so the step reads as an open question; the required asterisk and the incomplete step state mark it as unfinished.
