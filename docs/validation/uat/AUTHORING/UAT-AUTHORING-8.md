# UAT-AUTHORING-8: Author a Feat, a Race and a Vehicle

Author a Feat, a Race and a Vehicle.

Level 1 (Single-user basics) · Feature AUTHORING · Mode: Solo (P1) · Path position 26 of 195

## Prerequisites

- The account **P1** exists (a free account).
- The account **P2** exists (a free account), used only for the cross-role check.

## Accounts and windows

- **Roles used:** P1
- **Windows:** One browser, signed in as P1.
- **Settings:** Guided and Advanced both work. In Guided, **Activate** appears only on the last step, **Review** (use **Next** to reach it). Editing an Active record always opens the Advanced form.

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

1. [ ] **P1:** Open `<STAGING_URL>/feats/new`; create "UAT Sharp Eyes", save the draft, reload, then **Activate**.
2. [ ] **P1:** Search Feats for it, open it, **Export JSON**, then **Duplicate** it. On the copy open the **…** menu (More authoring actions), choose **Delete** and confirm.
3. [ ] **P1:** Open `<STAGING_URL>/races/new`; create "UAT Dwarf Line" as a base Race. Set its size, movement type and speed, and add one Feature named "UAT Darkvision" with a description. Save and **Activate**.
4. [ ] **P1:** Create another Race, "UAT Dwarf Line Hill": set it to **Subrace** and choose "UAT Dwarf Line" as its **Parent Race** (offered only while it is Active). **Activate** it.
5. [ ] **P1:** Open "UAT Dwarf Line", choose **Edit**, change the description of the "UAT Darkvision" Feature, **Activate**, then open the subrace and check that Feature.
6. [ ] **P1:** Try to delete "UAT Dwarf Line" while the subrace exists. Then delete the subrace, and after it "UAT Dwarf Line". If the first delete goes through, record it as a failure.
7. [ ] **P1:** Open `<STAGING_URL>/vehicles/new`; create "UAT Cart" and choose **Save Draft**. Then choose **Add an image** (possible only on a saved draft), upload [artwork.png](../assets/artwork.png) and choose **Save image**. Reload, **Activate**, and **Export JSON**.
8. [ ] **P1:** Delete the Vehicle.

## Expected

- Feats, Races and Vehicles each save as a draft, survive reload, and become active on **Activate**; exports download JSON.
- The subrace shows the changed parent trait after the parent is republished.
- Deleting a parent Race that has a published subrace is refused; deleting the subrace first works.
- The deleted Vehicle disappears from the list.

## Cross-role check

Run by a second person after the tester finishes, signed in to their own P2 account in their own browser (not part of the tester's run):

- **P2:** None of these appears in P2's Feats, Races or Vehicles lists.

## ACs covered

AUTHORING-7.1, AUTHORING-8.1, AUTHORING-10.1, AUTHORING-5.1

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

- **Status:** NOT RUN (change to PASSED, FAILED, BLOCKED or SKIPPED)
- **Date:**
- **Build:**
- **Device:** (desktop, tablet or phone; browser; real device or emulated width)
- **Tester:**
- **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
- **Notes:**
