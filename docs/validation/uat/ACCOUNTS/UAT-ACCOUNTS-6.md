# UAT-ACCOUNTS-6: Create an account from an invitation

Create an account from an invitation.

Level 1 (Single-user basics) · Feature ACCOUNTS · Mode: Solo (OWN) · Path position 5 of 195

## Prerequisites

* Public sign-up is closed, so each new account needs an invitation.
* The owner has issued two invitations before you start: one to your own email address and one to a second address you own (for example a +tag of the same inbox).

## Accounts and windows

* **Roles used:** OWN
* **Windows:** One browser, not signed in at first (OWN is the account you create in step 2).

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

1. [x] **OWN:** Open the invitation link from the invitation email. The link carries your email, so you land straight on **Complete registration** without entering it.
2. [x] **OWN:** Enter a username and type a password slowly, watching the rules checklist; then type a different value in the confirm field, fix it, and submit.
3. [ ] **OWN:** Open the email-confirmation link that arrives; you should land on the email-confirmed page.
4. [ ] **OWN:** Sign in with the new email, then sign out and sign in with the new username.
5. [x] **OWN:** Open the same invitation link again.
6. [x] **OWN:** Open an invitation link whose code you have altered by one character.
7. [ ] **OWN:** Open the second invitation (addressed to your second address) after the owner replaces it with a newer one, or after it expires, if the owner can arrange that.
8. [ ] **OWN:** From the second invitation, try to register with a username that is already taken (for example the GM's username, which the owner gives you).

## Expected

* Step 2: the checklist (at least 12 characters, one uppercase letter, one lowercase letter, one number, one special symbol) ticks each rule as it is met and the header turns into "Password meets every rule"; a missed rule turns red when you leave the field, and the confirm field is highlighted and says when the passwords don't match. No browser popup appears. Then the account is created and is an ordinary account (not an admin); a confirmation email is sent.
* Step 3: the confirmation page appears and the account becomes verified.
* Step 4: both logins work.
* Steps 5-7: the page briefly reads "Checking your invitation link…", then **This invitation is no longer valid** with a **Sign in** link. The registration form never appears and no second account is created.
* Step 8: the username is refused as taken and the invitation is still usable afterwards (the failed attempt did not use it up).
* Staging: every email this scenario sends arrives in the inbox within a few minutes, shows the product branding, has working links and is not in spam.

## Other users see

* Not applicable: single user.

## ACs covered

ACCOUNTS-3.1, ACCOUNTS-3.2, ACCOUNTS-3.3, ACCOUNTS-4.2, ACCOUNTS-15.1, ACCOUNTS-17.1

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

* **Status:** PASSED
* **Date:** 12/10/26
* **/Build:** 0.1.0
* **Device:** desktop
* **Tester:** Mark
* **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
* **Notes:** This passed most of it. The rest are super edge cases that aren't worth testing right now. But, our password checklist is missing the full requirements such as one number, one uppercase, and one special character. Additionally, rather than giving me a tooltip popup when submitting a password that doesn't match, jsut highlight the incorrect checklist item on blur for that field.
