# UAT-RULES-1: Authoring forms show, hide and require fields as choices change

Authoring forms show, hide and require fields as choices change.

Level 1 (Single-user basics) · Feature RULES · Mode: Solo (P1) · Path position 32 of 195

## Prerequisites

- **P1** is signed in with their own free account. No Campaign is needed.

## Accounts and windows

- **Roles used:** P1
- **Windows:** One browser, signed in as P1.
- **Settings:** set **Authoring experience** to **Advanced** in Settings, Preferences (new accounts start on Guided).

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

1. [ ] **P1:** Open `<STAGING_URL>/spells/new`.
2. [ ] **P1:** Enter a name and note which fields are shown. Change the Spell's level from a leveled Spell to a cantrip and note which fields appear or disappear (possibly none).
3. [ ] **P1:** Change it back. Check whether any field you had filled in earlier has been cleared.
4. [ ] **P1:** Choose a field whose answer reveals more fields: under Casting, choose Material in **Components** (it reveals **Material Description**); under Effects, choose **Add effect** and in **Range** set **Range Kind** to Distance (it reveals **Amount** and **Unit**). Try the other options too and note the new fields.
5. [ ] **P1:** Leave the revealed range **Amount** empty and try to **Activate**.
6. [ ] **P1:** Fill in the **Amount**. Type a **Material Description**, then remove Material from **Components**, which hides it.
7. [ ] **P1:** Choose Material again and check the field's value. **Save Draft**, reload, and compare the fields.
8. [ ] **P1:** Open `<STAGING_URL>/creatures/new`, enter a name, and repeat steps 4, 6 and 7 with **Category**: Beast reveals a **Mount Profile** in the step Profiles, NPC an **NPC Profile** and Companion a **Companion Profile**. Fill in one profile, change the Category to Monster and back, and look at it again. Choose **Save Draft**.
9. [ ] **P1:** Delete both drafts: open each one, open the **…** menu (More authoring actions), choose **Delete** and confirm.

## Expected

- Fields appear and disappear immediately as the choice changes; no stale fields remain on screen.
- A field that is required only for one choice is marked required only while that choice is selected.
- Step 5: publishing is not possible: **Activate** is greyed out, and the step that holds the missing field is not marked complete in the list of steps.
- Step 6-7: a field hidden by your choice has its value cleared; it is empty when it reappears.
- Required rules, options and labels are the same after reload of the saved draft.

## Other users see

- Not applicable: single user.

## ACs covered

RULES-1.1

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

- **Status:** NOT RUN (change to PASSED, FAILED, BLOCKED or SKIPPED)
- **Date:**
- **Build:**
- **Device:** (desktop, tablet or phone; browser; real device or emulated width)
- **Tester:**
- **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
- **Notes:**
