# UAT-BUILDER-2: Two windows on one draft cannot overwrite each other

Two windows on one draft cannot overwrite each other.

Level 1 (Single-user basics) · Feature BUILDER · Mode: Solo (P1) · Path position 34 of 195

## Prerequisites

- The account **P1** exists.
- Done in [UAT-BUILDER-1](UAT-BUILDER-1.md): Aria exists as a committed Character and the Builder journey is known. The draft for this scenario is made in step S1.

## Accounts and windows

- **Roles used:** P1
- **Windows:** One browser, signed in as P1.

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

S1. **P1:** Open `<STAGING_URL>/characters`, choose **Create**, enter the name "UAT Race Condition", and complete every step as in [BUILDER-1](UAT-BUILDER-1.md) steps 2 and 3 until **Review** says **Ready to activate**. Choose **Save Draft** (if it is greyed out, the draft is already saved), but do not activate. This is the saved draft the steps use.

1. [ ] **P1:** Open the draft in window A and in window B (two tabs of the same account): on the **Drafts** tab of **Characters**, choose its **Edit** icon. Wait until both show the name on the **Basics** step.
2. [ ] **P1:** In window A change the Character Name to "UAT RC One" and choose **Save Draft** (the Builder also saves by itself after a few seconds). Wait until the header says the changes are saved.
3. [ ] **P1:** In window B (still showing the old version; do not reload it) change the name to "UAT RC Two" and choose **Save Draft**. Note any message in the header and on the page.
4. [ ] **P1:** Reload window B.
5. [ ] **P1:** In window A, check that the name is "UAT RC One", then choose **Activate** and **Finalize**.
6. [ ] **P1:** In window B (still open, not reloaded since step 4), try to **Activate** and **Finalize** the same draft.
7. [ ] **P1:** Check the Characters list.
8. [ ] **P1:** Delete "UAT RC One" from **Characters** (its **Delete** icon, then confirm). P1 is back to 1 of 6 personal Characters (Aria).

## Expected

- Step 3: the save from the older window is refused with a message that a newer version exists; the draft keeps "UAT RC One".
- Step 4: window B now shows "UAT RC One".
- Step 5: the Character is created.
- Step 6: the second commit is refused because the draft was already consumed; no second Character is created.
- Step 7: exactly one "UAT RC One" Character exists.
- Step 8: it is gone and only Aria remains.

## Other users see

- Not applicable: single user.

## ACs covered

BUILDER-1.2, BUILDER-2.2

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

- **Status:** NOT RUN (change to PASSED, FAILED, BLOCKED or SKIPPED)
- **Date:**
- **Build:**
- **Device:** (desktop, tablet or phone; browser; real device or emulated width)
- **Tester:**
- **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
- **Notes:**
