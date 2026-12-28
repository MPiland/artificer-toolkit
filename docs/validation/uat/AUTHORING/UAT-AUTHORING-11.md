# UAT-AUTHORING-11: Share homebrew with a Campaign, then withdraw it

Share homebrew with a Campaign, then withdraw it.

Level 2 (GM setup) · Feature AUTHORING · Mode: Group (GM, P1, P2, P5) · Path position 53 of 195

## Prerequisites

- The account **P1** exists (a free account, a player in The Campaign).
- The account **P2** exists (a free account, a player in The Campaign), used only for the cross-role check.
- The account **GM** exists (a free account that hosts The Campaign).
- Done in [UAT-AUTHORING-4](UAT-AUTHORING-4.md): the Spell "UAT Ember Dart" is Active and owned by P1.
- The account **P5** exists and is not a member of The Campaign.

## Accounts and windows

- **Roles used:** GM, P1, P2, P5
- **Windows:** Each role is a different person in their own browser, signed in to their own account.

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

1. [ ] **P1:** Open the Campaign page of The Campaign, choose the **Content** tab (on a phone, pick it in **Campaign section**) and find **Campaign content**.
2. [ ] **P1:** Under **Your homebrew**, open the **Spell** group and tick "UAT Ember Dart". The group header then reads "1 of N shared".
3. [ ] **P2:** Open the **Content** tab of the same Campaign page and look at **Campaign content**.
4. [ ] **GM:** Do the same.
5. [ ] **P1:** Open "UAT Ember Dart", choose **Edit**, change the description, and **Activate** the new version.
6. [ ] **P2:** Reload **Campaign content** and choose the name "UAT Ember Dart" to open its page. Look for any way to change, copy or delete it.
7. [ ] **P2:** Look for a way to remove the share (it appears under **Shared by others**, shared by P1).
8. [ ] **GM:** Look for a way to remove the share. Do not use it: the next steps need the share.
9. [ ] **P1:** Remove the share: untick "UAT Ember Dart" in the **Spell** group. If a Character in The Campaign could be using it, confirm **Stop sharing** in the dialog.
10. [ ] **P2:** Reload **Campaign content**.
11. [ ] **P5:** P1 sends P5 the address of The Campaign page. P5 opens it.
12. [ ] **P1:** Make sure you own a draft Background and no Active one: open `<STAGING_URL>/backgrounds`, look under **Active** and **Drafts**, and create a draft if there is none. Back on the **Content** tab of The Campaign page, look at **Your homebrew** for a **Background** group. Delete the draft afterwards.

## Expected

- Step 2: the box saves at once; a failed change unticks the box and shows the reason.
- Step 3-4: P2 and the GM see the shared Spell as "shared by" P1; **Your homebrew** lists only the viewer's own homebrew, and types the viewer owns nothing of are hidden.
- Step 6: the Spell's page opens and shows the new description P1 activated. P2 sees no **Edit**, **Duplicate**, **Delete** or artwork controls.
- Step 7-8: only P1 (the recorded author) and the GM (the Campaign owner, who sees **Remove share**) can remove the share; P2 and other players see no remove control or are refused.
- Step 10: the entry is gone for P2.
- Step 11: P5 is not a member: the Campaign page shows no Campaign content and no share panel.
- Step 12: only active homebrew appears under **Your homebrew**; the draft Background does not, so no Background group shows.

## Other users see

- **P2 / GM:** See above. **P5:** nothing of The Campaign's content. (Maturity masking of shared content is not exercised here; it is an unverified part of AUTHORING-15.2.)

## ACs covered

AUTHORING-15.2, AUTHORING-15.3, AUTHORING-15.4, AUTHORING-2.2

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

- **Status:** NOT RUN (change to PASSED, FAILED, BLOCKED or SKIPPED)
- **Date:**
- **Build:**
- **Device:** (desktop, tablet or phone; browser; real device or emulated width)
- **Tester:**
- **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
- **Notes:**
