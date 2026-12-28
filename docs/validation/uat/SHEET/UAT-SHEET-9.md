# UAT-SHEET-9: Speed on the overview and the Movement panel

Speed on the overview and the Movement panel.

Level 1 (Single-user basics) · Feature SHEET · Mode: Solo (P1) · Path position 45 of 195

## Prerequisites

- The account **P1** exists.
- Done in [UAT-BUILDER-1](../BUILDER/UAT-BUILDER-1.md): Aria is committed and in no Campaign.

## Accounts and windows

- **Roles used:** P1
- **Windows:** One browser, signed in as P1.

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

1. [ ] **P1:** Open Aria's Sheet overview and read the Speed value.
2. [ ] **P1:** Open the Movement panel from the Speed value.
3. [ ] **P1:** Aria has only a walking speed, so give her a second one: beside another movement type listed as "not held" (for example Climb) enter 20 and press Enter. Then use **Movement shown on the sheet** to choose that type.
4. [ ] **P1:** Close the panel and re-read the overview Speed.
5. [ ] **P1:** Reload.
       R1. **P1:** In the Movement panel set **Movement shown on the sheet** back to **Automatic** and choose **Clear** beside the speed you added.

## Expected

- The overview shows the walking speed by default (25 ft for Aria, a Dwarf).
- The Movement panel lists every speed the Character has.
- After step 4 the overview shows the speed you chose; it is still chosen after reload.

## Other users see

- Not applicable: single user.

## ACs covered

SHEET-6.1

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

- **Status:** NOT RUN (change to PASSED, FAILED, BLOCKED or SKIPPED)
- **Date:**
- **Build:**
- **Device:** (desktop, tablet or phone; browser; real device or emulated width)
- **Tester:**
- **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
- **Notes:**
