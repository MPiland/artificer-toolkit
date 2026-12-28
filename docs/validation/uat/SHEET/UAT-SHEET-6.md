# UAT-SHEET-6: Equipment, inventory, attunement and deleting an item

Equipment, inventory, attunement and deleting an item.

Level 1 (Single-user basics) · Feature SHEET · Mode: Group (P1, P2) · Path position 42 of 195

## Prerequisites

- The account **P1** exists.
- The account **P2** exists (only tries to open P1's Sheet).
- Done in [UAT-BUILDER-1](../BUILDER/UAT-BUILDER-1.md): Aria is committed and in no Campaign.
- Done in [UAT-AUTHORING-7](../AUTHORING/UAT-AUTHORING-7.md): duplicating an Equipment item is known. That scenario deletes its "UAT Blade", so step S1 makes a new one.

## Accounts and windows

- **Roles used:** P1, P2
- **Windows:** Each role is a different person in their own browser, signed in to their own account.

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

S1. **P1:** In `<STAGING_URL>/equipment` open the SRD Longsword, choose **Duplicate**, name the copy "UAT Blade", turn on **Requires Attunement**, and **Activate** it.

1. [ ] **P1:** On Aria's Sheet open the **Inventory** tab, choose **Manage Equipment**, pick "UAT Blade" under **Equipment** and choose **Add Item** four times, so there are four separate rows (step 4 needs four). Close the panel.
2. [ ] **P1:** Put away anything Aria holds: open each item marked Main hand or Off hand and turn off **Equipped** under **Customize**. Then open one "UAT Blade" and turn **Equipped** on. Check the **Actions** tab and any bonus it grants.
3. [ ] **P1:** Turn **Equipped** off, check the **Actions** tab, then turn it on again.
4. [ ] **P1:** Turn **Attuned** on (also under **Customize**) for three of the "UAT Blade" rows, one after the other, then try the fourth. Note which rows show Attuned and any message.
5. [ ] **P1:** In **Manage Equipment**, move some currency from **Carried** to a container such as Aria's starting pack using **From**, **To**, **Currency type to move**, **Amount to move** and **Move Currency**. If Aria has no container, add a Backpack first.
6. [ ] **P1:** Go to Equipment, delete "UAT Blade" (confirm any prompt), and return to Aria's Sheet.
7. [ ] **P1:** Send P2 the address of Aria's Sheet. **P2:** Open it.
       R1. **P1:** Remove any "UAT Blade" still in the inventory (**Remove** under **Customize**) and equip Aria's own weapon and shield again.

## Expected

- Equipping adds the item's action or bonus; unequipping removes it. Attunement uses a slot and is refused beyond the limit.
- Currency totals stay consistent (the amount moved leaves one place and arrives in the other; the type does not change).
- After step 6 the "UAT Blade" rows Aria already holds stay in the inventory and keep working, with their action and bonus. The deleted item is no longer offered under **Equipment** in **Manage Equipment**.
- Step 7: P2 cannot open Aria's Sheet (it is in no Campaign); P2 sees a refusal or not-found page, not P1's data.

## Other users see

- **P2:** must NOT see Aria's inventory, currency or notes at any point in this scenario.

## ACs covered

SHEET-4.2, SHEET-4.3, SHEET-4.4

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

- **Status:** NOT RUN (change to PASSED, FAILED, BLOCKED or SKIPPED)
- **Date:**
- **Build:**
- **Device:** (desktop, tablet or phone; browser; real device or emulated width)
- **Tester:**
- **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
- **Notes:**
