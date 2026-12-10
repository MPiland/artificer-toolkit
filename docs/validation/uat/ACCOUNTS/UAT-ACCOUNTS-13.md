# UAT-ACCOUNTS-13: Campaign text masks blocked words for standard viewers

Campaign text is never refused for language; in a Campaign whose content setting is standard (the default), blocked words are masked for every member except the author. Usernames are the only text that is refused (see [UAT-ACCOUNTS-7](UAT-ACCOUNTS-7.md)).

Level 1 (Single-user basics) · Feature ACCOUNTS · Mode: Solo (GM) · Path position 10 of 195

## Prerequisites

* **GM** has an account and has not created a Campaign yet (a free account hosts one active Campaign; this scenario creates and deletes its own).

## Accounts and windows

* **Roles used:** GM
* **Windows:** One browser, signed in as GM.

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

1. [ ] **GM:** Open `<STAGING_URL>/campaigns/new`.
2. [ ] **GM:** In **Campaign name** type `Cassandra's Classic Table ass_muncher` and create the Campaign. Look at its name on the Campaign page.
3. [ ] **GM:** Open that Campaign's notes and save a note containing `AssMuncher, ass-muncher and Glass_house`.
4. [ ] **GM:** Delete the Campaign and wait for **Campaign deleted.**, so you have no Campaign again for [UAT-CAMPAIGN-1](../CAMPAIGN/UAT-CAMPAIGN-1.md).

## Expected

* Step 2: the Campaign is created, not refused. As its owner you see the name exactly as you typed it.
* Step 3: the note saves, not refused.
* Step 4: the Campaign is deleted and disappears from your list.
* What other members see (masked) is checked in [UAT-CAMPAIGN-2](../CAMPAIGN/UAT-CAMPAIGN-2.md), once a player has joined.

## Other users see

* Not applicable: single user.

## ACs covered

ACCOUNTS-7.5

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

* **Status:** FAILED
* **Build:** 0.1.0
* **Device:** (desktop, tablet or phone; browser; real device or emulated width)
* **Tester:** Mark
* **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
* **Notes:** ass_muncher was accepted immediately. But shouldn't it be? We didn't say they COULDN'T create stufff with those words, just that it should be filtered by the profanity filter if their user profile wasn't set to mature, right? I get the usernames, that's fine blocking it.
