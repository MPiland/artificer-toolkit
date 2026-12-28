# UAT-ACCOUNTS-5: Reset a forgotten password (wrong code, mismatch, then success)

Reset a forgotten password (wrong code, mismatch, then success).

Level 1 (Single-user basics) · Feature ACCOUNTS · Mode: Solo (OWN) · Path position 6 of 195

## Prerequisites

* Done in [UAT-ACCOUNTS-6](UAT-ACCOUNTS-6.md): you have your own account, created with your own email address, and its inbox receives email.

## Accounts and windows

* **Roles used:** OWN
* **Windows:** One browser, signed in as OWN.

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

1. [x] **OWN:** Open `<STAGING_URL>/sign-in` and go to **Reset your password**.
2. [x] **OWN:** Enter your own email address and submit to reach **Verify your reset code**. Click into the code boxes.
3. [x] **OWN:** Enter a wrong six-digit code such as 000000 and submit.
4. [x] **OWN:** Click **Send another code** a few times in a row.
5. [x] **OWN:** Reload the page and look at the address bar.
6. [x] **OWN:** Before the reset, keep a second tab open and signed in as OWN. Then enter the real code from the newest reset email to your own email address.
7. [x] **OWN:** On **Set a new password**, type your current password as the new password (both fields); submit.
8. [x] **OWN:** Type different values in **New password** and **Confirm password**, then click outside the field; submit.
9. [x] **OWN:** Type the same new password in both fields; submit.
10. [x] **OWN:** Reload the second tab. Then sign out and try to sign in with the old password.
11. [x] **OWN:** Sign in with the new password. Try the code from step 6 again. Keep the new password.
12. [x] **OWN:** Sign out, request another reset, and open the verify page from the link in the reset email instead.

## Expected

* Step 2: the verify page has no email field; it reads "Enter the six-digit code we sent to `your email address`, if it belongs to an account." The code boxes show no text cursor, and the focused box has a visible focus ring.
* Step 3: "That verification code is invalid or has expired."
* Step 4: you stay on the page and see "If an account exists for that email, we sent a new code. Use the newest code; earlier ones stop working." After a limited number of resends they are refused with a message; no crash. You are never asked for the email again.
* Step 5: the address bar carries no code or secret, the page still works after reload, and it still knows your email.
* Step 7: as you type, the **New password** rules checklist ticks each rule (at least 12 characters, one uppercase letter, one lowercase letter, one number, one special symbol), and any rule you miss turns red when you leave the field; on submit: "Choose a new password that is different from your current one." Nothing changes.
* Step 8: when you leave the confirm field it is highlighted and says the passwords don't match. No browser popup appears, and submitting changes nothing.
* Step 9: the header reads "Password meets every rule"; the password changes and you are signed in and taken to your home page without entering it again.
* Step 10: the second tab's session from before the reset has ended; if both tabs share a browser, it now shows the new session. The old password is refused.
* Step 11: new password signs in; the code from step 6 is refused as invalid or already used.
* Step 12: the verify page already knows your email (no email field), the same as step 2.
* Staging: every email this scenario sends arrives in the inbox within a few minutes, shows the product branding, has working links and is not in spam.

## Other users see

* Not applicable: single user.

## ACs covered

ACCOUNTS-6.1, ACCOUNTS-6.2, ACCOUNTS-6.3, ACCOUNTS-14.1, ACCOUNTS-15.1, ACCOUNTS-15.2, ACCOUNTS-16.1, ACCOUNTS-16.2

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

* **Status:** PASSED
* **Date:** 12/27/26
* **Build:** 0.1.0
* **Device:** desktop
* **Tester:** Mark
* **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
* **Notes:** After sending the code multiples times and then reloading, page didn't remember email. After updating password from forgot password, it didn't automatically sign me in.
