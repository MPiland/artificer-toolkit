# UAT-AUTHORING-5: Author a Class and see the Spell guard

Author a Class and see the Spell guard.

Level 1 (Single-user basics) · Feature AUTHORING · Mode: Solo (P1) · Path position 24 of 195

## Prerequisites

- The account **P1** exists (a free account).
- Done in [UAT-AUTHORING-4](UAT-AUTHORING-4.md): the Spell "UAT Ember Dart" is Active and lists a Class.

## Accounts and windows

- **Roles used:** P1
- **Windows:** One browser, signed in as P1.
- **Settings:** Guided and Advanced both work. In Guided, **Activate** appears only on the last step, **Review** (use **Next** to reach it). Editing an Active record always opens the Advanced form.

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

1. [ ] **P1:** Open `<STAGING_URL>/classes/new`.
2. [ ] **P1:** Name it "UAT Ember Mage", fill the required fields (**Class type** and **Hit die**) and choose **Save Draft**, then **Activate**.
3. [ ] **P1:** Open "UAT Ember Dart", choose **Edit**, add "UAT Ember Mage" to **Classes** under Relationships, save the draft and **Activate** again. Then open the **Class** filter on `<STAGING_URL>/spells`.
4. [ ] **P1:** Open the Class list and open "UAT Ember Mage".
5. [ ] **P1:** Delete "UAT Ember Mage" while the Spell still lists it, and confirm. Look at the Class list, then open "UAT Ember Dart".
6. [ ] **P1:** Choose **Edit** on "UAT Ember Dart", remove the deleted Class from **Classes**, and **Activate** it again. Look at the **Class** filter of the Spell list.
7. [ ] **P1:** Open an SRD Class (for example Fighter), choose **Duplicate**, then open the **…** menu (More authoring actions) on the copy, choose **Delete** and confirm.

## Expected

- Step 2-4: the Class is active, appears in the Class list, and is selectable on the Spell and in the Spell Class filter.
- Step 5: the delete goes through (owners can always delete their own content); the Class leaves the Class list, and the Spell is still Active and still opens.
- Step 6: the Spell activates without the deleted Class, and the Class is not in the Spell filter.
- Step 7: a copy opens as a draft and discards cleanly.

## Other users see

- Not applicable: single user.

## ACs covered

AUTHORING-4.3, AUTHORING-4.4, AUTHORING-4.1

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

- **Status:** NOT RUN (change to PASSED, FAILED, BLOCKED or SKIPPED)
- **Date:**
- **Build:**
- **Device:** (desktop, tablet or phone; browser; real device or emulated width)
- **Tester:**
- **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
- **Notes:**
