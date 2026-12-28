# UAT-AUTHORING-4: Author, publish and filter a homebrew Spell with artwork

Author, publish and filter a homebrew Spell with artwork.

Level 1 (Single-user basics) · Feature AUTHORING · Mode: Solo (P1) · Path position 23 of 195

## Prerequisites

- The account **P1** exists (a free account).
- Use the provided file [assets/artwork.png](../assets/artwork.png): the Spell artwork (step 3).
- Use the provided file [assets/avatar-a.png](../assets/avatar-a.png): the different image used in step 5.

## Accounts and windows

- **Roles used:** P1
- **Windows:** One browser, signed in as P1.
- **Settings:** set **Authoring experience** to **Advanced** in Settings, Preferences (new accounts start on Guided). The Guided Spell form has no casting time or Class field.

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

1. [ ] **P1:** Open `<STAGING_URL>/spells/new`.
2. [ ] **P1:** Name it "UAT Ember Dart" and set a level (for example 1) under Basics. Under Casting set a casting time and the **Magic School**. Under Relationships add the Wizard Class (or another SRD Class) to **Classes**.
3. [ ] **P1:** Choose **Save Draft** (artwork can only be added to a saved draft). Then choose **Add an image** under Basics, pick [artwork.png](../assets/artwork.png) with **Choose image**, choose **Save image**, reload and confirm the artwork shows.
4. [ ] **P1:** Publish with **Activate**.
5. [ ] **P1:** Choose **Edit** on the Active Spell, change the description and choose **Save Draft** (this starts a new draft). Choose **Change image** and save [avatar-a.png](../assets/avatar-a.png) as a different image. Then open the **…** menu (More authoring actions), choose **Delete**, check that the dialog says it deletes the draft, and confirm. Open the Spell again.
6. [ ] **P1:** Open `<STAGING_URL>/spells`, filter by the level, school and Class you chose and find "UAT Ember Dart". Read the casting time in its row (there is no casting time filter).
7. [ ] **P1:** Change a filter so it should not match and confirm it disappears.
8. [ ] **P1:** Open the Spell and choose **Export JSON** on it.
9. [ ] **P1:** Choose **Duplicate**. The copy opens as a draft that is already saved and already named "UAT Ember Dart Copy".
10. [ ] **P1:** Open the signed-out page `<STAGING_URL>/spells` in a private window (not signed in).

## Expected

- Step 3: the draft artwork survives reload.
- Step 5: the draft's image and the Active version's image are separate: discarding the new draft image leaves the first image on the Active Spell.
- Step 6: the Spell appears under every matching filter and the result count includes it; the row shows current labels for level, school and Class.
- Step 7: it no longer appears under a non-matching filter, with the count updated.
- Step 9: the copy opens as a new draft with a different URL and the same content; the original is unchanged.
- Step 10: the signed-out visit shows no homebrew and requires sign-in.

## Cross-role check

Run by a second person after the tester finishes, signed in to their own P2 account in their own browser (not part of the tester's run):

- **P2:** Searching Spells for "UAT Ember" finds nothing (private homebrew).

## ACs covered

AUTHORING-9.1, AUTHORING-9.2, AUTHORING-9.3, AUTHORING-12.3, AUTHORING-4.1

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

- **Status:** NOT RUN (change to PASSED, FAILED, BLOCKED or SKIPPED)
- **Date:**
- **Build:**
- **Device:** (desktop, tablet or phone; browser; real device or emulated width)
- **Tester:**
- **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
- **Notes:**
