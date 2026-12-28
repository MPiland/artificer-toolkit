# UAT-AUTHORING-14: Author a Fireball-like spell from scratch

Author a Fireball-like spell from scratch.

Level 1 (Single-user basics) · Feature AUTHORING · Mode: Solo (P1) · Path position 30 of 195

## Prerequisites

- The account **P1** exists (a free account).

## Accounts and windows

- **Roles used:** P1
- **Windows:** One browser, signed in as P1.
- **Settings:** set **Authoring experience** to **Advanced** in Settings, Preferences (new accounts start on Guided). Keep the SRD Fireball open in a second tab as the reference. Start a stopwatch before step 1.

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

1. [ ] **P1:** Start the timer. Open `<STAGING_URL>/spells/new`.
2. [ ] **P1:** Under Basics, enter the **Name** "UAT Fireball Copy" and a **Description** and set **Level** to Level 3. Under Casting, set **Magic School** to Evocation, leave **Casting Time** at **Amount** 1 and **Unit** Round (the Spell page shows this as "1 Action"), and choose Verbal, Somatic and Material **Components**. Under Relationships, add Sorcerer and Wizard to **Classes**.
3. [ ] **P1:** Under Effects, add one effect. In **How It Starts** set **Kind** to Action and **Trigger** to Saving Throw. In **Saving Throw** (choose **Add Saving Throw** if it is empty) set **DC Method** to **Source Save DC**, and **Save Ability** to Dexterity. Set **Activation** to Action with **Amount** 1.
4. [ ] **P1:** Set **Range** to Distance, **Amount** 150, **Unit** Feet. Choose **Add Shape** and set **Shape Kind** to Sphere with **Radius** **Amount** 20, **Unit** Feet. Under **Targeting** (choose **Add Targeting** if it is empty) set **Target Selection** to Area Contents and **Target Eligibility** to Any valid target.
5. [ ] **P1:** Under **Outcome Paths** open the path that is already there and set it as the first path: **Outcome Path** On Save Failure, **Outcome Group** Single, **Selection Model** Direct, **Starts From** Source. In its **Result** set **Outcome Type** Single and add an outcome: **Effect Kind** Damage, **Damage Type** Fire, **Value Kind** Dice, **Scaling Kind** Per Level, **Scaling Source** Spell Cast Level.
6. [ ] **P1:** In that outcome's **Levels** table add seven rows: **Level** 3 with **Damage Dice** `8d6`, then 4 with `9d6`, 5 with `10d6`, 6 with `11d6`, 7 with `12d6`, 8 with `13d6`, 9 with `14d6`.
7. [ ] **P1:** Add a second path (**Add outcome path**): **Outcome Path** On Save Success, with the same Group, Selection Model and Starts From. Add an outcome with the same Effect Kind, Damage Type, Value Kind, Scaling Kind and Scaling Source, and set **Amount Modifier** to Half.
8. [ ] **P1:** In the second outcome's **Levels** table enter the same seven rows again (levels 3 to 9, `8d6` to `14d6`).
9. [ ] **P1:** Choose **Save Draft**, reload, then **Activate**. Stop the timer.
10. [ ] **P1:** Open the published copy in the reader view beside the SRD **Fireball** and compare casting time, range, area, save, damage on a failed save, damage on a successful save, and the upcast table. For a value the reader view does not show (area, dice, half damage and the upcast table), compare the two forms: **Edit** on your copy, and the SRD page address with `/edit` added (locked, read only). Record which values you could only find in the form.
11. [ ] **P1:** Record the time taken and the difficulty rating, then delete the Spell.

## Expected

- Step 3-8: each field exists in the Advanced form under the label given.
- Step 7-8 (expected behaviour, not a failure): the second path asks you to restate the full seven-row level table, because half damage on a save is a modifier on a separate path with its own table, not a derived value. The "+1d6 per slot above 3rd" rule is also entered as seven written-out rows, not as one rule. Note how long these two steps took and whether you made a typo in the second table. Deriving both is a known candidate improvement (authoring audit), not part of this scenario.
- Step 9: the copy activates, with the same totals the SRD Fireball has.
- Step 10: the reader view of the copy matches Fireball on every mechanical line: DEX save, 20-foot sphere, 150 feet, 8d6 on a failed save, half on a success, 9d6 at 4th level up to 14d6 at 9th.

## Cross-role check

Run by a second person after the tester finishes, signed in to their own P2 account in their own browser (not part of the tester's run):

- **P2:** Searching Spells for "UAT Fireball" finds nothing.

**Record**: time from step 1 to step 9, difficulty 1 to 5, the time spent on steps 7 and 8 alone, and every typo or mismatch you had to correct between the two tables.

## ACs covered

none of the registered ACs. Authoring-effort check, as [UAT-AUTHORING-13](UAT-AUTHORING-13.md).

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

- **Status:** NOT RUN (change to PASSED, FAILED, BLOCKED or SKIPPED)
- **Date:**
- **Build:**
- **Device:** (desktop, tablet or phone; browser; real device or emulated width)
- **Tester:**
- **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
- **Notes:**
