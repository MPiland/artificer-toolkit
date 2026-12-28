# UAT-ACCOUNTS-10: Superadmin moderation

Superadmin moderation.

Level 1 (Single-user basics) · Feature ACCOUNTS · Mode: Group (GM, P1, SUPERADMIN) · Path position 14 of 195

## Prerequisites

* **SUPERADMIN** is a superadmin account (the owner's own) that is a member of no Campaign. To make an account a superadmin: in the Convex staging dashboard, open **Functions**, choose `authAdmin:setRole`, click **Run function** and enter `{ "email": "<sign-in email>", "role": "superadmin" }`. The account needs a verified email. Use `"role": "user"` to undo it.
* **GM** and **P1** have accounts. No Campaign is needed.

## Accounts and windows

* **Roles used:** GM, P1, SUPERADMIN
* **Windows:** Each role is a different person in their own browser, signed in to their own account.

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

1. [x] **SUPERADMIN:** Sign in and open `<STAGING_URL>/social/moderation`.
2. [x] **SUPERADMIN:** Read the list of items waiting for review.
3. [x] **GM:** If the list is empty, open P1's profile in **Social** and use the report action so there is something to moderate.
4. [x] **SUPERADMIN:** Open an item and choose **Start review**. Then enter an audit reason and choose **Resolve report** or **Dismiss report**.
5. [x] **SUPERADMIN:** Reload the page.
6. [x] **P1:** Sign in and check your own profile and notifications. Nothing tells you that you were reported.

## Expected

* The moderation list loads for the superadmin and only for them.
* Opening and reviewing an item works and the decision persists after reload.
* The reported player is not told about the report or its resolution, and never sees the moderation tools. Only suspending the profile (or hiding a listing) changes what players see.

## Other users see

* **P1:** Sees no report, no notification and no moderation controls.

## ACs covered

ACCOUNTS-9.2, ACCOUNTS-9.4

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

* **Status:** PASSED
* **Date: 12/27/26** 
* **Build: 0.1.0**
* **Device:** (desktop, tablet or phone; browser; real device or emulated width)
* **Tester: Mark**
* **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
* **Notes:**
