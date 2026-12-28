# UAT-BUILDER-4: Removing content a Character uses repairs the Character

Removing content a Character uses repairs the Character.

Level 1 (Single-user basics) · Feature BUILDER · Mode: Solo (P1) · Path position 37 of 195

## Prerequisites

- The account **P1** exists.
- Done in [UAT-AUTHORING-8](../AUTHORING/UAT-AUTHORING-8.md): the Feat "UAT Sharp Eyes" is Active and owned by P1.
- Done in [UAT-AUTHORING-3](../AUTHORING/UAT-AUTHORING-3.md) and [UAT-AUTHORING-7](../AUTHORING/UAT-AUTHORING-7.md): making a Background and an Equipment item is known. Both scenarios delete what they made, so steps S2 and S3 make "UAT Wanderer" and "UAT Blade" again.

## Accounts and windows

- **Roles used:** P1
- **Windows:** One browser, signed in as P1.

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

S1. **P1:** Open "UAT Sharp Eyes" in Feats and choose **Edit** (an Active Feat always opens as the full form, in Guided and Advanced mode alike). Under Grants add one row in **Proficiency Grants** with **Selection Kind** Automatically Granted, **Proficiency Kind** Skill, **Authoring Mode** Selected and the skill Perception, then **Activate**. This gives the Feat an effect you can see on a Sheet.
S2. **P1:** Open `<STAGING_URL>/backgrounds/new` and name the Background "UAT Wanderer". In **Features** use the add button to add one Feature, name it "Special Training", and on its Grants add one row under **Feat Grants** with **Selection Kind** Player Chooses, **Count** 1, **Duplicate Policy** Unique and **Authoring Mode** All. Confirm each open editor with its **Add** button. Fill any other required field and choose **Activate**. (In Guided mode, the default, go through the steps to reach Features; in Advanced mode it is a section of the one page.)
S3. **P1:** In `<STAGING_URL>/equipment` open the SRD Longsword, choose **Duplicate**, name the copy "UAT Blade" and **Activate** it.
S4. **P1:** Build a Character named "UAT Reconcile" as in [BUILDER-1](../BUILDER/UAT-BUILDER-1.md) steps 1 to 4 and 8 to 10, with these differences: do not take Perception as a skill, give Strength at least 13, choose the Background "UAT Wanderer" and, in its Feat choice, "UAT Sharp Eyes"; on **Equipment & Currency** use **Manual inventory**, **Add Item** to add "UAT Blade". After **Finalize**, on the Sheet, use **Manage HP** to take 3 damage so hit points are below maximum. In **Inventory** open any item other than "UAT Blade", open **Customize** and write a custom note on it.

1. [ ] **P1:** On the Sheet of "UAT Reconcile" note the Feat's effect (proficiency in Perception), the current hit points, the inventory with your note, and the URL.
2. [ ] **P1:** Open "UAT Sharp Eyes", choose **Edit**, change its description and **Activate** the new version (a replacement).
3. [ ] **P1:** Reopen "UAT Reconcile"'s Sheet, then open it in the Builder (**Edit character** in the Sheet header) and look at the **Background** and **Review** steps. Change nothing; choose **Discard draft** in the **…** menu to leave.
4. [ ] **P1:** Delete "UAT Sharp Eyes" from its Feat page (**Delete**, then confirm).
5. [ ] **P1:** Open the Character list (look under **Drafts**) and open the Character from there to see what its Sheet page shows.
6. [ ] **P1:** Choose **Resume Builder** and read the **Background** and **Review** steps before changing anything.
7. [ ] **P1:** On the **Background** step choose another Feat in the empty Feat choice (Grappler is the built-in one), then choose **Activate** and **Finalize** on the repaired Character.
8. [ ] **P1:** Check the Sheet, then do the same with the Background and the Equipment, one at a time. Delete "UAT Wanderer", open the Builder, read **Review**, choose the Background Acolyte with its choices, then **Activate** and **Finalize**. Delete "UAT Blade", then look at the Character list, the Sheet inventory and the Builder.
9. [ ] **P1:** Delete "UAT Reconcile" from **Characters** (its **Delete** icon, then confirm). P1 is back to 1 of 6 personal Characters (Aria).

## Expected

- Step 3: the Character still works; the Sheet's URL, name, hit points and inventory are unchanged after the replacement.
- Step 5: the Character is marked as needing repair and the Sheet blocks play with a message that it needs repair.
- Step 6: the preview removes only the invalid grant (the missing Feat); everything else is kept.
- Step 7-8: committing returns the Character to Active; hit points (still damaged), the custom inventory note and the identity are unchanged. The Feat's effect, and later the Background's contributions, are gone from the Sheet; unrelated choices remain. "UAT Blade" stays in the inventory and keeps working after its source is deleted, because the Character already owns it; no repair is asked for.

## Other users see

- Not applicable: "UAT Reconcile" is in no Campaign, so no other account is involved. (Repair of a Character that is in a Campaign is [UAT-BUILDER-5](UAT-BUILDER-5.md).)

## ACs covered

BUILDER-3.1, BUILDER-3.2, BUILDER-3.3, AUTHORING-3.3, AUTHORING-7.2, AUTHORING-6.4

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

- **Status:** NOT RUN (change to PASSED, FAILED, BLOCKED or SKIPPED)
- **Date:**
- **Build:**
- **Device:** (desktop, tablet or phone; browser; real device or emulated width)
- **Tester:**
- **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
- **Notes:**
