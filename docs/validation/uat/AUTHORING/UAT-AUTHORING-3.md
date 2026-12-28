# UAT-AUTHORING-3: Background lifecycle — create, save, publish, replace, export, delete

Background lifecycle — create, save, publish, replace, export, delete.

Level 1 (Single-user basics) · Feature AUTHORING · Mode: Solo (P1) · Path position 21 of 195

## Prerequisites

- The account **P1** exists (a free account).
- The account **P2** exists (a free account), used only for the cross-role check.

## Accounts and windows

- **Roles used:** P1
- **Windows:** One browser, signed in as P1.
- **Settings:** set **Authoring experience** to **Advanced** in Settings, Preferences (new accounts start on Guided). In Guided the empty name in step 2 stops you at **Next**, before **Activate** is shown.

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

1. [ ] **P1:** Open `<STAGING_URL>/backgrounds/new`.
2. [ ] **P1:** Leave the name empty and try to publish: look at the **Activate** button and at the marks in the list of steps.
3. [ ] **P1:** Enter the name "UAT Wanderer", fill the required fields, and choose **Save Draft**.
4. [ ] **P1:** Reload, then go to `<STAGING_URL>/backgrounds`, switch the list to **Drafts** and find your draft.
5. [ ] **P1:** Open it, choose **Resume Draft**, change the description, and choose **Activate**.
6. [ ] **P1:** Confirm it is now in the list under **Active** and use the search box and filters to find it.
7. [ ] **P1:** Open it, choose **Edit**, change the name to "UAT Wanderer II" and choose **Save Draft**. Then make another change that is invalid: clear the **Name**.
8. [ ] **P1:** Try to **Activate** the invalid version. In a second tab, look at the list under **Active**.
9. [ ] **P1:** Enter the name "UAT Wanderer II" again and choose **Activate**.
10. [ ] **P1:** Choose **Export JSON** on it.
11. [ ] **P1:** Choose **Edit**, change the description and choose **Save Draft**, so that the Background has a draft. Open it again from the list under **Active** (choose **View active** if the page shows the draft), choose **Delete** and confirm. Then look at the list under **Active** and under **Drafts**.
12. [ ] **P1:** Open the draft that is left under **Drafts**, choose **Delete** and confirm.

## Expected

- Step 2: publishing is not possible: **Activate** is greyed out and the step with the missing required field is not marked complete; nothing becomes active.
- Step 4: your saved draft survives reload and is listed as a draft.
- Step 5-6: it becomes the Active version and appears in the list when searched and filtered.
- Step 8: the invalid draft cannot be published (**Activate** is greyed out and the incomplete step shows where the problem is), and the previously active "UAT Wanderer" is still the Active version.
- Step 9: the corrected version replaces the old one atomically: the list shows "UAT Wanderer II" and the old name is gone.
- Step 10: a JSON file downloads.
- Step 11: the Background is gone from **Active**; its draft is kept under **Drafts**, not silently lost.
- Step 12: the deleted draft is gone and the list returns.

## Cross-role check

Run by a second person after the tester finishes, signed in to their own P2 account in their own browser (not part of the tester's run):

- **P2:** After step 3 and again after step 9, search Backgrounds for "UAT Wanderer": it never appears (a draft is private, and homebrew stays private until shared; see [UAT-AUTHORING-11](UAT-AUTHORING-11.md)).

## ACs covered

AUTHORING-3.1, AUTHORING-3.2, AUTHORING-12.2, AUTHORING-13.1, AUTHORING-13.2, AUTHORING-2.3, PLATFORM-21.1

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

- **Status:** NOT RUN (change to PASSED, FAILED, BLOCKED or SKIPPED)
- **Date:**
- **Build:**
- **Device:** (desktop, tablet or phone; browser; real device or emulated width)
- **Tester:**
- **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
- **Notes:**
