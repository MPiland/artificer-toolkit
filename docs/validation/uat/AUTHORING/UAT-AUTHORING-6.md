# UAT-AUTHORING-6: Creature copy, computed AC and the item loadout

Creature copy, computed AC and the item loadout.

Level 3 (Core play) · Feature AUTHORING · Mode: Solo (GM) · Path position 94 of 195

## Prerequisites

- The account **GM** exists (a free account that hosts The Campaign).
- The account **P1** exists (a free account, a player in The Campaign), used only for the cross-role check.
- **The Campaign** (hosted by GM, with P1 seated as a player) has a Scene and a started Encounter the GM can add a creature to, built in the SCENE and ENCOUNTER scenarios. P1 has a Character in The Campaign (Aria, a Level 1 Fighter, built in UAT-BUILDER-1).
- Done in [UAT-AUTHORING-4](UAT-AUTHORING-4.md): P1 owns the Active Spell "UAT Ember Dart".

## Accounts and windows

- **Roles used:** GM
- **Windows:** One browser, signed in as GM.
- **Settings:** set **Authoring experience** to **Advanced** in Settings, Preferences (new accounts start on Guided). The Guided Creature form has no loadout field.

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

1. [ ] **GM:** Open the SRD Wolf at `<STAGING_URL>/creatures` and read its Armor Class and any natural armor line.
2. [ ] **GM:** Open the SRD Goblin and read its Armor Class and its loadout (main hand, off hand, carried, worn).
3. [ ] **GM:** Choose **Duplicate** on the Goblin and name the copy "UAT Goblin". The loadout is in the step **Equipment / Loadout**.
4. [ ] **GM:** In the loadout, change the **Main hand** entry from the Scimitar to a two-handed weapon (for example Greatsword), keep the Shield entry at **Off hand**, choose **Save Draft** and try to **Activate**. Record the exact message.
5. [ ] **GM:** Change the Main hand entry back to the Scimitar, keep the shield and choose **Save Draft**. The form does not show the AC: open the copy's page (**Drafts** in the Creature list) and note the Armor Class there, then choose **Resume Draft** to continue.
6. [ ] **GM:** Remove the shield and **Save Draft**. Note the AC on the page, in the same way.
7. [ ] **GM:** Add an entry for "Shield +1" with **Use State** Off hand, **Save Draft**, and note the AC again.
8. [ ] **GM:** Look for any field that sets a fixed Armor Class or an AC note.
9. [ ] **GM:** Choose **Save Draft** and **Activate**, then add UAT Goblin to an Encounter of The Campaign (see Prerequisites).
10. [ ] **GM:** Start that Encounter and choose **Open turn order** at the live table. On the UAT Goblin's row, choose **Equipment · AC** and note the items, the place of each and the Armor Class. Choose **Drop** beside the Shield +1, then **Apply**, and note the Armor Class. In **Add an item** find the Shield +1, set it to **Off hand**, choose **Apply** and note the Armor Class. Then add a two-handed weapon in the **Main hand**, set the Scimitar to **Carried**, choose **Apply** and record the exact message.

## Expected

- Wolf shows AC 13 (10 + 2 Dex + 1 natural). Goblin shows 15 (leather armor, shield), matching its stat block.
- Step 4: the form refuses or clears the off hand when a two-handed weapon is in the main hand.
- Step 5-7: the AC recomputes from what is worn and held: no shield lowers it by 2; the +1 shield raises it by 1 over a plain shield.
- Step 8: there is no free-text AC field; AC is computed.
- Step 9: the Encounter creature copies the authored loadout.
- Step 10: the row lists the authored loadout, each item at its authored place. Nothing changes until **Apply**. Dropping the +1 shield lowers the Armor Class by 3, and adding it back in the off hand raises it by 3. The two-handed weapon beside the shield is refused with "A two-handed main-hand item blocks the off hand.", and the instance keeps its items and Armor Class. Only that instance changes: the authored UAT Goblin keeps its loadout and AC.

## Cross-role check

Run by a second person after the tester finishes, signed in to their own P1 account in their own browser (not part of the tester's run):

- **P1:** At the live table, look at the UAT Goblin's row after step 10. P1 sees no Armor Class and no **Equipment** control for it.

## ACs covered

AUTHORING-5.1, AUTHORING-17.1, AUTHORING-17.2, AUTHORING-17.3

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

- **Status:** NOT RUN (change to PASSED, FAILED, BLOCKED or SKIPPED)
- **Date:**
- **Build:**
- **Device:** (desktop, tablet or phone; browser; real device or emulated width)
- **Tester:**
- **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
- **Notes:**
