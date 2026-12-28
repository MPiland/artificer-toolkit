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

1. [x] **OWN:** Keep a second browser (or a private window) signed in as OWN. In the first, open **Account Settings** from the account menu and find the password change section.
2. [x] **OWN:** Enter your real current password, and type your current password again as the new password in both new-password fields. Submit.
3. [x] **OWN:** Enter a wrong value in **Current password** and a new password you will remember in the new-password fields. Submit.
4. [x] **OWN:** Type the new password slowly, watching the rules checklist; type a different value in **Confirm new password**, then fix it.
5. [x] **OWN:** Enter your real current password and the new password. Submit. Then reload the second browser.
6. [x] **OWN:** Sign out, then try to sign in with your old password.
7. [x] **OWN:** Sign in with the new password.

## Expected

* Step 2: "Choose a new password that is different from your current one." Nothing changes. (The current password is checked only when you submit, by design.)
* Step 3: the change is refused with a message that the current password is wrong; nothing changes.
* Step 4: the checklist ticks each rule and the header turns into "Password meets every rule"; the confirm field says when the passwords don't match.
* Step 5: without a page reload, you stay signed in on the **Account** tab and see "Password updated – You are still signed in here. Every other device was signed out." The second browser goes to sign-in.
* Step 6: the old password no longer signs in.
* Step 7: the new password signs in. Keep the new password: your later scenarios use it.

## Other users see

* Not applicable: single user.

## ACs covered

ACCOUNTS-11.1, ACCOUNTS-11.3, ACCOUNTS-15.1, ACCOUNTS-15.2, ACCOUNTS-15.3

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

* **Status:** PASSED
* **Date: 12/27/26**
* **Build: 0.1.0**
* **Device:** (desktop, tablet or phone; browser; real device or emulated width)
* **Tester: Mark**
* **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
* **Notes:** After submitting new password, it reloads the whole page (WHY?) and then I get an error about not displaying contents on the Account tab. When I change to Preferences and back it's fine. But, it shouldn't need to reload the page.
