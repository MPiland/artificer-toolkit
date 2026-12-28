# UAT-AUTHORING-12: Option descriptions and adding a Check and a DC

Option descriptions and adding a Check and a DC.

Level 1 (Single-user basics) · Feature AUTHORING · Mode: Solo (P1) · Path position 28 of 195

## Prerequisites

- The account **P1** exists (a free account).

## Accounts and windows

- **Roles used:** P1
- **Windows:** One browser, signed in as P1.
- **Settings:** set **Authoring experience** to **Advanced** in Settings, Preferences (new accounts start on Guided).

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

1. [ ] **P1:** Open `<STAGING_URL>/creatures/new` and find a field with System options such as speeds, senses, damage types, skills or abilities.
2. [ ] **P1:** Hover (or focus) several options in the dropdown and read the tooltip.
3. [ ] **P1:** Do the same for damage types on a new Spell (under Effects choose **Add effect**, open its outcome, set **Effect Kind** to Damage and open **Damage Type**) and for proficiencies on a new Class.
4. [ ] **P1:** In the Spell editor, enter a name. Under Effects, in **How It Starts** of the effect, set **Trigger** to **Check**; if the **Check** group is empty choose **Add Check**. If the Check already holds a **DC**, choose **Remove DC**. Then choose **Add DC**.
5. [ ] **P1:** Save the draft and reload.
6. [ ] **P1:** Open the **…** menu (More authoring actions), choose **Delete** and confirm. Leave the Creature and Class forms without saving.

## Expected

- Step 2-3: each System option shows a tooltip with the description of that option (not blank, not a raw code).
- Step 4: adding a Check and a DC each creates a filled-in default row ready to edit, without an error.
- Step 5: the added rows survive the reload.

## Other users see

- Not applicable: single user.

## ACs covered

AUTHORING-18.1, AUTHORING-19.1, AUTHORING-20.1

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

- **Status:** NOT RUN (change to PASSED, FAILED, BLOCKED or SKIPPED)
- **Date:**
- **Build:**
- **Device:** (desktop, tablet or phone; browser; real device or emulated width)
- **Tester:**
- **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
- **Notes:**
