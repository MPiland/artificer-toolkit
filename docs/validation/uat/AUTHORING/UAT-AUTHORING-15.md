# UAT-AUTHORING-15: Author an Empowered Spell-like feature that spends a resource pool

Author an Empowered Spell-like feature that spends a resource pool.

Level 1 (Single-user basics) · Feature AUTHORING · Mode: Solo (P1) · Path position 31 of 195

## Prerequisites

- The account **P1** exists (a free account).

## Accounts and windows

- **Roles used:** P1
- **Windows:** One browser, signed in as P1.
- **Settings:** set **Authoring experience** to **Advanced** in Settings, Preferences (new accounts start on Guided). Keep the SRD Sorcerer's **Empowered Spell** option (Classes, Sorcerer, Metamagic) open as the reference. Start a stopwatch before step 1.

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

1. [ ] **P1:** Start the timer. Open `<STAGING_URL>/feats/new` and enter the **Name** "UAT Empowered Copy" and a **Description** (paste the SRD Empowered Spell text or write your own).
2. [ ] **P1:** Under **Charges** in Basics (choose **Add Charges**) define the pool the feature spends, a stand-in for sorcery points: choose a **Limit Kind** (for example Fixed amount, with a number of points) and a **Reset Kind** of Long Rest.
3. [ ] **P1:** Under Effects, add one effect. In **How It Starts** set **Kind** to Passive and **Trigger** to Activated.
4. [ ] **P1:** In **Cast Modifier** (choose **Add Cast Modifier**), choose the pool from the **Charges** list (the pool from step 2, listed under the Feat's name). Set **Charge Cost** to 1. In **Rerolls damage dice after the roll** (choose its Add button first) set **Damage dice rerolled** to 0, **Plus the modifier of** to Charisma, and **At least** to 1.
5. [ ] **P1:** Under **Outcome Paths** open the path that is already there: **Outcome Path** On Use, **Outcome Group** Single, **Selection Model** Direct. In its **Result**, add an outcome with **Effect Kind** Manual Adjudication, a **Reason** of your choice, and **Instructions** such as "The chosen damage dice are rolled again, and the new rolls stand."
6. [ ] **P1:** Choose **Save Draft**, reload, confirm the pool is still selected in **Cast Modifier**, then **Activate**. Stop the timer.
7. [ ] **P1:** Open the published copy in the reader view beside the SRD Empowered Spell and compare: the cost (1 point), the Charisma-based reroll count with a minimum of one, and the pool it spends. For a value the reader view does not show, compare the two forms: **Edit** on your copy, and the SRD Sorcerer page address with `/edit` added (locked, read only; Metamagic, then its option Empowered Spell). Record which values you could only find in the form.
8. [ ] **P1:** Choose **Edit**, rename the Feat (a pool is listed under its owner's name), **Activate** again, choose **Edit** again and reopen the Cast Modifier.
9. [ ] **P1:** Record the time taken and the difficulty rating, then delete the Feat.

## Expected

- Step 4: the pool is chosen from a list, not typed as an ID; a feature with no pool defined offers an empty list rather than a free-text box. If the picker does not list the Feat's own pool (the SRD defines the pool on the Class, under Resource, Charges), record that; building a homebrew Class to hold the pool is the fallback and counts toward the time.
- Step 6: the chosen pool survives the reload and the feature activates.
- Step 7: the copy and the SRD Empowered Spell agree on cost, reroll count and minimum, and both name the pool they spend.
- Step 8: the Cast Modifier still points at the same pool, now shown under the Feat's new name.

## Cross-role check

Run by a second person after the tester finishes, signed in to their own P2 account in their own browser (not part of the tester's run):

- **P2:** Searching Feats for "UAT Empowered" finds nothing.

**Record**: time from step 1 to step 6, difficulty 1 to 5, and whether you found the pool link without help.

## ACs covered

AUTHORING-21.1, AUTHORING-21.2; also an authoring-effort check.

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

- **Status:** NOT RUN (change to PASSED, FAILED, BLOCKED or SKIPPED)
- **Date:**
- **Build:**
- **Device:** (desktop, tablet or phone; browser; real device or emulated width)
- **Tester:**
- **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
- **Notes:**
