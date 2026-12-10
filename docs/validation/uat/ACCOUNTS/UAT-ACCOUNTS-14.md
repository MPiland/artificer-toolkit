# UAT-ACCOUNTS-14: Change your password in Account Settings

Change your password in Account Settings.

Level 1 (Single-user basics) · Feature ACCOUNTS · Mode: Solo (OWN) · Path position 7 of 195

## Prerequisites

* Done in [UAT-ACCOUNTS-6](UAT-ACCOUNTS-6.md): you have your own account, created with your own email address.

## Accounts and windows

* **Roles used:** OWN
* **Windows:** One browser, signed in as OWN.

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

1. [x] **OWN:** Open **Account Settings** from the account menu and find the password change section.
2. [x] **OWN:** Enter a wrong value in **Current password** and a new password you will remember in the new-password fields. Submit.
3. [x] **OWN:** Enter your real current password and the same new password. Submit.
4. [ ] **OWN:** Sign out, then try to sign in with your old password.
5. [ ] **OWN:** Sign in with the new password.

## Expected

* Step 2: the change is refused with a message that the current password is wrong; nothing changes.
* Step 3: the change is accepted and confirmed, and this window stays signed in. Any other browser or device signed in to the account is signed out and asks for the new password.
* Step 4: the old password no longer signs in.
* Step 5: the new password signs in. Keep the new password: your later scenarios use it.

## Other users see

* Not applicable: single user.

## ACs covered

ACCOUNTS-11.1, ACCOUNTS-11.3

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

* **Status:** FAILED
* **Date:**
* **Build:**
* **Device:** (desktop, tablet or phone; browser; real device or emulated width)
* **Tester:**
* **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
* **Notes:** Current password should have a check if it matches, right? Not sure security concerns on that. New password should show the same thing as sign up with a check saying it matches criteria. No check if confirm new password matches at all. I was signed out as soon as I changed the password and I used the same password for the new as the current and it allowed it. It should've stayed signed in.
