# UAT-SHEET-1: Edit a personal Sheet and reload

Edit a personal Sheet and reload.

Level 1 (Single-user basics) · Feature SHEET · Mode: Solo (P1) · Path position 39 of 195

## Prerequisites

- The account **P1** exists.
- Done in [UAT-BUILDER-1](../BUILDER/UAT-BUILDER-1.md): Aria, a level-1 Fighter, is committed and in no Campaign.

## Accounts and windows

- **Roles used:** P1
- **Windows:** One browser, signed in as P1.

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

1. [ ] **P1:** Open Characters from the main menu and choose **Aria** to open the Character Sheet.
2. [ ] **P1:** Note the current hit points shown in the vitals area.
3. [ ] **P1:** Choose **Manage HP**, enter 3 as the amount, choose **Damage**, and close the panel.
4. [ ] **P1:** Turn **Inspiration** on.
5. [ ] **P1:** In the Conditions area choose **Add Condition** (at phone width, tap **Conditions** first), pick one condition (for example Poisoned), write a short note in **Condition notes (optional)**, and choose **Add**.
6. [ ] **P1:** Open the **Inventory** tab, choose **Manage Equipment**, and add an item (choose it under **Equipment**, set **Quantity**, then **Add Item**). In the same panel change a currency amount (for example choose copper as the **Currency type**, enter 5 as the **Amount** and choose **Apply Currency**).
7. [ ] **P1:** Open the **Notes** tab, choose **New Note**, enter a title and a short note, and choose **Create Note**.
8. [ ] **P1:** Reload the browser page.
9. [ ] **P1:** Compare every item you changed with what the Sheet now shows.
10. [ ] **P1:** In a second browser tab of the same account, open the same Sheet and change the hit point amount by one more point of damage; then, in the first tab (not reloaded), apply one more point of healing.
11. [ ] **P1:** Reload both tabs.

## Expected

- Step 3: current hit points drop by exactly 3 from step 2 (it cannot drop below 0).
- After step 8 the damage, Inspiration, the condition and its note, the inventory change, the currency change and the note are all still there, with no duplicates.
- Step 10: both edits land one after the other or one is refused with a visible message; no edit is silently lost. After step 11 both tabs show the same hit points.
- The Sheet shows only content from sources the Character is allowed to use. (Content disabled for a Campaign is not exercised here, because Aria is in no Campaign yet.)

## Other users see

- Not applicable: single user.

## ACs covered

SHEET-1.1, SHEET-1.3, SHEET-1.4, SHEET-5.2

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

- **Status:** NOT RUN (change to PASSED, FAILED, BLOCKED or SKIPPED)
- **Date:**
- **Build:**
- **Device:** (desktop, tablet or phone; browser; real device or emulated width)
- **Tester:**
- **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
- **Notes:**
