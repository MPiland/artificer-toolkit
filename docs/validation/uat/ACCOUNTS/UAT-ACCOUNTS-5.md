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
2. [x] **OWN:** Enter your own email address and submit to reach **Verify your reset code**.
3. [x] **OWN:** Enter a wrong six-digit code such as 000000 and submit.
4. [ ] **OWN:** Request a new code from the same page (resend) a few times in a row.
5. [x] **OWN:** Reload the page and look at the address bar.
6. [x] **OWN:** Before the reset, keep a second tab open and signed in as OWN. Then enter the real code from the newest reset email to your own email address.
7. [x] **OWN:** On **Update password**, type different values in **New password** and **Confirm password**; submit.
8. [x] **OWN:** Type the same new password in both fields; submit.
9. [x] **OWN:** Try to sign in with the old password, and reload the second tab.
10. [x] **OWN:** Sign in with the new password. Try the code from step 6 again. Keep the new password.

## Expected

* Step 3: "That verification code is invalid or has expired."
* Step 4: resends work a limited number of times, then are refused with a message; no crash.
* Step 5: the address bar carries no code or secret and the page still works after reload.
* Step 7: "Enter the same password in both fields." and nothing changes.
* Step 8: the password changes; you can sign in with it.
* Step 9: the old password is refused, and the second tab signed in as OWN before the reset is signed out after reload.
* Step 10: new password signs in; the code from step 6 is refused as invalid or already used.
* Staging: every email this scenario sends arrives in the inbox within a few minutes, shows the product branding, has working links and is not in spam.

## Other users see

* Not applicable: single user.

## ACs covered

ACCOUNTS-6.1, ACCOUNTS-6.2, ACCOUNTS-6.3

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

* **Status:** MIXED
* **Date:** 12/10/26
* **Build:** 0.1.0
* **Device:** desktop
* **Tester:** Mark
* **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
* **Notes:** It allowed me to use the same password as the old one when resetting and it shouldn't. That's the point of resetting. Can't request multiple times because it makes me enter the same email again. Instead, it should just say email sent and not go back to enter email. Having to enter email on the verification code piece is a bit weird also. It should carry from the page before on the request or from the link in the email.
