# UAT-ACCOUNTS-13: Campaign text masks blocked words for standard viewers

Campaign text is never refused for language; in a Campaign whose content setting is standard (the default), blocked words are masked for everyone on the Campaign page, its owner included. The owner still sees the name as typed in Campaign Settings. Usernames are the only text that is refused (see [UAT-ACCOUNTS-7](UAT-ACCOUNTS-7.md)).

Level 1 (Single-user basics) · Feature ACCOUNTS · Mode: Solo (GM) · Path position 10 of 195

## Prerequisites

* **GM** has an account and has not created a Campaign yet (a free account hosts one active Campaign; this scenario creates and deletes its own).

## Accounts and windows

* **Roles used:** GM
* **Windows:** One browser, signed in as GM.

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

1. [x] **GM:** Open `<STAGING_URL>/campaigns/new`.
2. [x] **GM:** In **Campaign name** type `Cassandra's Classic Table ass_muncher`, leave **Who can find it** on **Private**, and create the Campaign. Look at its name on the Campaign page, then in **Campaign Settings**.
3. [x] **GM:** Open that Campaign's notes and save a note containing `AssMuncher, ass-muncher and Glass_house`.
4. [x] **GM:** Delete the Campaign and wait for **Campaign deleted.**, so you have no Campaign again for [UAT-CAMPAIGN-1](../CAMPAIGN/UAT-CAMPAIGN-1.md).

## Expected

* Step 2: the Campaign is created, not refused. The Campaign page shows `Cassandra's Classic Table ****_muncher`; **Campaign Settings** shows the name exactly as you typed it. If you already host an active Campaign, creation is refused with "Your plan allows 1 active hosted Campaign. Archive or delete one to make room."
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
* **Date:** 12/27/26
* **Build:** 0.1.0
* **Device:** (desktop, tablet or phone; browser; real device or emulated width)
* **Tester:** Mark
* **Failure details:** Failed on creation after entering information
* **Notes:** Got this error "**Campaign not created**

  \[CONVEX M(campaigns/create:create)] \[Request ID: 73e561a889b34188] Server Error Called by client"
