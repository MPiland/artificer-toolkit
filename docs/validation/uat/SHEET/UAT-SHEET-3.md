# UAT-SHEET-3: Learn, prepare and cast spells from the Sheet

Learn, prepare and cast spells from the Sheet.

Level 1 (Single-user basics) · Feature SHEET · Mode: Solo (P1) · Path position 41 of 195

## Prerequisites

- The account **P1** exists.
- Done in [UAT-BUILDER-1](../BUILDER/UAT-BUILDER-1.md): the Builder journey for a new Character is known; "UAT Wizard" is built in step S1.

## Accounts and windows

- **Roles used:** P1
- **Windows:** One browser, signed in as P1.

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

S1. **P1:** Build a Wizard of level 1 named "UAT Wizard" in the Builder, as in [BUILDER-1](../BUILDER/UAT-BUILDER-1.md) steps 1 to 4 and 8 to 10, with a high Intelligence, and activate it. If the **Classes** step offers level 1 spells for the spellbook, leave at least one unchosen if **Review** allows it (a level 1 Wizard can know six). Leave it in no Campaign.

1. [ ] **P1:** Open UAT Wizard's Sheet and the **Spells** tab.
2. [ ] **P1:** Note the number of remaining first-level slots.
3. [ ] **P1:** Choose **Manage Spells**. Under **Available spells** find a level 1 spell the Wizard does not know (use **Show more spells** if needed) and choose **Learn**. If the Wizard already knows six, choose **Forget** on one first. (**Search spells** on the tab itself finds only spells the Wizard already has.)
4. [ ] **P1:** Still in **Manage Spells**, choose **Prepare** on a level 1 spell the Wizard knows that is not yet prepared (if the limit is reached, **Unprepare** another first). Close the panel.
5. [ ] **P1:** On the **Spells** tab choose **Cast** on a prepared first-level spell.
6. [ ] **P1:** Reload the page.
7. [ ] **P1:** Take a long rest (see [UAT-SHEET-2](UAT-SHEET-2.md)), then check the slot count.
8. [ ] **P1:** In **Manage Spells** choose **Unprepare** on the spell you prepared in step 4.
9. [ ] **P1:** In **Manage Spells** choose **Forget** on the spell you learned in step 3.
10. [ ] **P1:** Delete "UAT Wizard" from **Characters** (confirm). P1 is back to 1 of 6 personal Characters (Aria).

## Expected

- Each action is reflected within about a second without reloading.
- Casting reduces the matching slot count by one; it is still reduced after reload.
- The long rest restores the slots.
- Unprepared and forgotten spells no longer appear as prepared or known; they remain findable under **Available spells** in **Manage Spells**.

## Other users see

- Not applicable: single user.

## ACs covered

SHEET-1.2

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

- **Status:** NOT RUN (change to PASSED, FAILED, BLOCKED or SKIPPED)
- **Date:**
- **Build:**
- **Device:** (desktop, tablet or phone; browser; real device or emulated width)
- **Tester:**
- **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
- **Notes:**
