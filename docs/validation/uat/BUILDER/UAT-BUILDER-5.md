# UAT-BUILDER-5: Withdrawing shared content reconciles assigned Characters

Withdrawing shared content reconciles assigned Characters.

Level 2 (GM setup) · Feature BUILDER · Mode: Group (GM, P1) · Path position 54 of 195

## Prerequisites

- The account **P1** exists and is seated as a player in The Campaign.
- The account **GM** exists and hosts The Campaign.
- Done in [UAT-CAMPAIGN-9](../CAMPAIGN/UAT-CAMPAIGN-9.md): P1 is seated in The Campaign with Aria as their Campaign Character.
- Done in [UAT-AUTHORING-11](../AUTHORING/UAT-AUTHORING-11.md): sharing homebrew with a Campaign is known.

## Accounts and windows

- **Roles used:** GM, P1
- **Windows:** Each role is a different person in their own browser, signed in to their own account.

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

S1. **GM:** Open `<STAGING_URL>/feats/new`, name the Feat "UAT Shared Edge", under Grants add one row in **Proficiency Grants** with **Selection Kind** Automatically Granted, **Proficiency Kind** Skill, **Authoring Mode** Selected and the skill Perception, then **Activate**. Open `<STAGING_URL>/backgrounds/new` and name the Background "UAT Shared Wanderer". In **Features** use the add button to add one Feature, name it "Special Training", and on its Grants add one row under **Feat Grants** with **Selection Kind** Player Chooses, **Count** 1, **Duplicate Policy** Unique and **Authoring Mode** All. Confirm each open editor with its **Add** button. Fill any other required field and **Activate**. (In Guided mode, the default, go through the steps to reach Grants and Features; in Advanced mode they are sections of the one page.) Then share both with The Campaign as in [AUTHORING-11](../AUTHORING/UAT-AUTHORING-11.md) steps 1 and 2: tick them under **Your homebrew**, in the **Feat** and **Background** groups. The content must be the GM's: a player keeps access to their own homebrew whether or not it is shared.
S2. **P1:** Build and activate a Character named "UAT Shared" with built-in content only (as in [BUILDER-1](UAT-BUILDER-1.md) steps 1 to 4 and 8 to 10; do not take Perception as a skill and give Strength at least 13). The shared content is offered only once the Character is in The Campaign.
S3. **P1:** With no Encounter running, on The Campaign's Party roster choose **Add Character** and pick "UAT Shared" (it lands on the bench beside Aria), then choose **Mark active** on it. Open "UAT Shared" in the Builder (**Edit character** in the Sheet header), change the Background to "UAT Shared Wanderer", choose "UAT Shared Edge" in its Feat choice, then **Activate** and **Finalize** (the build with the new Feat joins the party for this arc).

1. [ ] **P1:** Confirm "UAT Shared" has the Background and the Feat's effect (proficiency in Perception) on the Sheet.
2. [ ] **GM:** Untick "UAT Shared Edge" in **Your homebrew** (under **Feat**) and confirm **Stop sharing** in the dialog.
3. [ ] **P1:** Wait a few seconds, reload **Characters** and open "UAT Shared" (look under **Drafts**). Check its Sheet page, then choose **Resume Builder** and read the **Background** and **Review** steps.
4. [ ] **P1:** On the **Background** step choose another Feat in the empty Feat choice (Grappler is the built-in one), then **Activate** and **Finalize** to commit the repair.
5. [ ] **GM:** Reload The Campaign page.
6. [ ] **GM:** Share "UAT Shared Edge" again ([UAT-AUTHORING-11](../AUTHORING/UAT-AUTHORING-11.md) step 2). **P1:** In the Builder choose it again in place of the other Feat, then **Activate** and **Finalize**. **GM:** use **Remove player** on P1 in The Campaign Party and confirm. **P1:** wait a few seconds, then open "UAT Shared" and your Characters list.
       R1. **GM:** Invite P1 back into The Campaign (the invite steps in the CAMPAIGN scenarios). **P1:** Accept, then on the Party roster choose **Add Character** and pick Aria (the removal released both Characters, so Aria is the Active Character again at once). Then delete "UAT Shared" from **Characters** (P1 is back to 1 of 6 personal Characters). **GM:** Delete the Background "UAT Shared Wanderer" and the Feat "UAT Shared Edge".

## Expected

- Step 3: the Character no longer holds the shared grant; the rest of its private state survives.
- Step 4: the Character returns to Active after the commit.
- Step 5: the Campaign shows no remnant of the withdrawn content.
- Step 6: P1's personal Characters keep everything except grants that came through the Campaign; nothing is left half-reconciled, and "UAT Shared" is released from the Campaign and still opens (in the Builder for repair, because its Background and Feat came through the Campaign).

## Other users see

- **GM:** Sees the Campaign content list without the Feat after step 2 and the Party without P1 after step 6. P2 is not involved.

## ACs covered

BUILDER-3.4

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

- **Status:** NOT RUN (change to PASSED, FAILED, BLOCKED or SKIPPED)
- **Date:**
- **Build:**
- **Device:** (desktop, tablet or phone; browser; real device or emulated width)
- **Tester:**
- **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
- **Notes:**
