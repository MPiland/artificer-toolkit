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

1. [ ] **OWN:** Open the invitation link from the invitation email. The link carries your email, so you land straight on **Complete registration** without entering it.
2. [ ] **OWN:** Enter a username and type a password slowly, watching the rules checklist; then type a different value in the confirm field, fix it, and submit.
3. [ ] **OWN:** Open the email-confirmation link that arrives; you should land on the email-confirmed page.
4. [ ] **OWN:** Sign in with the new email, then sign out and sign in with the new username.
5. [ ] **OWN:** Open the same invitation link again.
6. [ ] **OWN:** Open an invitation link whose code you have altered by one character.
7. [ ] **OWN:** Open the second invitation (addressed to your second address) after the owner replaces it with a newer one, or after it expires, if the owner can arrange that.
8. [ ] **OWN:** From the second invitation, try to register with a username that is already taken (for example the GM's username, which the owner gives you).

## Expected

* Step 2: the checklist ticks each rule as it is met and the header turns into "Password meets every rule"; the confirm field says when the passwords don't match. Then the account is created and is an ordinary account (not an admin); a confirmation email is sent.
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

* **Status:** MIXED
* **Date:** 12/10/26
* **Build:** 0.1.0
* **Device:** desktop
* **Tester:** Mark
* **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
* **Notes:** First, we don't register with email since it's part of the invitation link and takes the user straight to the complete the account page. Second, it should tell them that the invitation link is no longer valid if it's been used and the user has already registered. But instead, it's allowing me to complete sign up. Also, let's add like a green check mark or something on sign up that says the new password fits all criteria. Now, what did PASS was all the checked criteria and it did not let me complete registration again for the same email so that's good.
