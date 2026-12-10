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

1. [ ] **OWN:** Keep a second browser (or a private window) signed in as OWN. In the first, open **Account Settings** from the account menu and find the password change section.
2. [ ] **OWN:** Enter your real current password, and type your current password again as the new password in both new-password fields. Submit.
3. [ ] **OWN:** Enter a wrong value in **Current password** and a new password you will remember in the new-password fields. Submit.
4. [ ] **OWN:** Type the new password slowly, watching the rules checklist; type a different value in **Confirm new password**, then fix it.
5. [ ] **OWN:** Enter your real current password and the new password. Submit. Then reload the second browser.
6. [ ] **OWN:** Sign out, then try to sign in with your old password.
7. [ ] **OWN:** Sign in with the new password.

## Expected

* Step 2: "Choose a new password that is different from your current one." Nothing changes. (The current password is checked only when you submit, by design.)
* Step 3: the change is refused with a message that the current password is wrong; nothing changes.
* Step 4: the checklist ticks each rule and the header turns into "Password meets every rule"; the confirm field says when the passwords don't match.
* Step 5: the page reloads with you still signed in and shows "Password updated – You are still signed in here. Every other device was signed out." The second browser goes to sign-in.
* Step 6: the old password no longer signs in.
* Step 7: the new password signs in. Keep the new password: your later scenarios use it.

## Other users see

* Not applicable: single user.

## ACs covered

ACCOUNTS-11.1, ACCOUNTS-11.3, ACCOUNTS-15.1, ACCOUNTS-15.2, ACCOUNTS-15.3

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

* **Status:** FAILED
* **Date:**
* **Build:**
* **Device:** (desktop, tablet or phone; browser; real device or emulated width)
* **Tester:**
* **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
* **Notes:** Current password should have a check if it matches, right? Not sure security concerns on that. New password should show the same thing as sign up with a check saying it matches criteria. No check if confirm new password matches at all. I was signed out as soon as I changed the password and I used the same password for the new as the current and it allowed it. It should've stayed signed in.
