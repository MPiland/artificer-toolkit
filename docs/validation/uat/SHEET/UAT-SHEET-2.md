# UAT-SHEET-2: Short and long rest

Short and long rest.

Level 1 (Single-user basics) · Feature SHEET · Mode: Solo (P1) · Path position 40 of 195

## Prerequisites

- The account **P1** exists.
- Done in [UAT-SHEET-1](UAT-SHEET-1.md): Aria has taken damage (SHEET-1 step 3).

## Accounts and windows

- **Roles used:** P1
- **Windows:** One browser, signed in as P1.

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

1. [ ] **P1:** On Aria's Sheet open the **Actions** tab and spend one use of Second Wind (the minus control beside its uses). Choose **Manage HP** and set **Max HP adjustment** to -1. If current hit points are now at maximum, also take 3 **Damage**. Then note hit points, hit dice (a level 1 Fighter has one), the spent use, and any condition or exhaustion level.
2. [ ] **P1:** In the hit point area choose **Short Rest**. Read the preview before confirming.
3. [ ] **P1:** In the preview, use the plus control under **Spend Hit Dice** to choose one hit die, leave **Apply rolled healing automatically** ticked, and choose the **Roll** button. The dice roll at once (a personal Sheet has no **Roll dice** prompt, whatever the automatic-roll setting); note the result and dismiss it if it stays on screen.
4. [ ] **P1:** Choose **Take Short Rest**.
5. [ ] **P1:** Note hit points, hit dice, and which resources came back.
6. [ ] **P1:** Add a condition (**Add Condition**) and raise exhaustion to level 1, then choose **Long Rest**, read the preview, tick **Remove the current Max HP adjustment**, and choose **Take Long Rest**.
7. [ ] **P1:** Reload the page.
       R1. **P1:** Remove the conditions still on Aria (from SHEET-1 and step 6) and lower exhaustion to 0 if any is left, so they do not affect later scenarios.

## Expected

- The short-rest preview lists the hit dice you may spend and what recovers; confirming adds the rolled healing to hit points and reduces remaining hit dice by the number rolled.
- Short-rest resources come back; long-rest-only resources do not come back on a short rest.
- After the long rest hit points are at maximum, spent resources and spell slots are restored, and only the hit dice and exhaustion changes the rest policy allows are applied.
- Effects that a rest should end (such as a reduced maximum hit points that ends on rest) are gone; effects that are not rest-ended stay (here the Max HP adjustment goes and the condition stays).
- After reload the values are unchanged (no second rest effect is applied).

## Other users see

- Not applicable: single user.

## ACs covered

SHEET-2.1, SHEET-2.2, SHEET-2.3

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

- **Status:** NOT RUN (change to PASSED, FAILED, BLOCKED or SKIPPED)
- **Date:**
- **Build:**
- **Device:** (desktop, tablet or phone; browser; real device or emulated width)
- **Tester:**
- **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
- **Notes:**
