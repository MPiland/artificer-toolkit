# UAT-BUILDER-3: Choice-heavy builds — multiclass and spellcaster

Choice-heavy builds — multiclass and spellcaster.

Level 1 (Single-user basics) · Feature BUILDER · Mode: Solo (P2) · Path position 35 of 195

## Prerequisites

- The account **P2** exists.

## Accounts and windows

- **Roles used:** P2
- **Windows:** One browser, signed in as P2.

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

1. [ ] **P2:** On `<STAGING_URL>/characters` choose **Create** and start "UAT Multi": enter the name and an **Advancement**, and choose a Race. On the **Abilities & HP** step assign the scores first, with Strength and Dexterity both 13 or higher (a second class is not offered without the scores it needs). Then, on the **Classes** step, use **Add Class** to add Fighter level 1.
2. [ ] **P2:** Use **Add Class** again to add Rogue as a second class and give each class its level (**Change class** replaces a class; it does not add one).
3. [ ] **P2:** Complete the remaining choices (**Hit Point Method**, skills, Background, equipment), then choose **Activate** and **Finalize**.
4. [ ] **P2:** On the Sheet check the class line, hit dice, hit points and proficiencies.
5. [ ] **P2:** In the Builder start "UAT Cleric": add the Cleric class at level 1 and choose Life under **Subclass**. Give Wisdom a high score.
6. [ ] **P2:** Choose the cantrips and any other spells the class offers on the **Classes** step (**Spells** tab), finish, then **Activate** and **Finalize**. On the Sheet open the **Spells** tab, choose **Manage Spells** and use **Prepare** to prepare at least one level 1 spell. Note what you prepared.
7. [ ] **P2:** On the **Spells** tab check the prepared list and slots, **Cast** a level 1 spell and watch the slot count.
8. [ ] **P2:** In the Builder start "UAT Dragon": a Dragonborn of any class; choose the ancestry under **Draconic Ancestry option** on the **Race** step, finish, then **Activate** and **Finalize**.
9. [ ] **P2:** On the Sheet check the breath weapon and resistance match the ancestry you chose.
10. [ ] **P2:** Open **Characters** and delete "UAT Multi", "UAT Cleric" and "UAT Dragon" (the **Delete** icon on each, then confirm). P2 is back to 0 of 6 personal Characters; Bryn is built in [UAT-BUILDER-7](UAT-BUILDER-7.md).

## Expected

- Step 4: the Sheet shows both classes with their levels, combined hit dice of both types, and proficiencies from the first class only where the rules say so.
- Step 7: the prepared spells match the choices; slots match the Cleric level; casting a spell lowers that slot by one.
- Step 9: ancestry-dependent features (damage type of the breath weapon, resistance) match your choice.
- Each build commits with no error and a clean Sheet.
- Step 10: the three Characters are gone from the list and P2 has none left.

## Other users see

- Not applicable: single user.

## ACs covered

BUILDER-2.1

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

- **Status:** NOT RUN (change to PASSED, FAILED, BLOCKED or SKIPPED)
- **Date:**
- **Build:**
- **Device:** (desktop, tablet or phone; browser; real device or emulated width)
- **Tester:**
- **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
- **Notes:**
