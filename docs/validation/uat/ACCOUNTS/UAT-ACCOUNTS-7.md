# UAT-ACCOUNTS-7: Choose, change and protect a username

Choose, change and protect a username.

Level 1 (Single-user basics) · Feature ACCOUNTS · Mode: Solo (OWN) · Path position 9 of 195

## Prerequisites

* Done in [UAT-ACCOUNTS-6](UAT-ACCOUNTS-6.md): you have your own account, created with your own email address.
* You know a username that another account already uses (for example the GM's, which the owner gives you) for step 2.

## Accounts and windows

* **Roles used:** OWN
* **Windows:** One browser, signed in as OWN.

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

1. [ ] **OWN:** Open `<STAGING_URL>/settings/profile`.
2. [ ] **OWN:** In **Username** type the GM's username (the owner gives it to you). Note the availability message and try to save with **Save profile**.
3. [ ] **OWN:** Type the GM's username in different capitalisation and try again.
4. [ ] **OWN:** Type `ass_muncher`, then `AssMuncher`, then `Ass1Muncher`, then `assmuncher`; pause after each and click outside the field, then try to save.
5. [ ] **OWN:** Type `Cassandra`, then `Classic`, then `Glasshouse`; check the availability message for each without saving.
6. [ ] **OWN:** Type your username with `_Two` added and choose **Save profile**.
7. [ ] **OWN:** Reload the page. Sign out and sign in using your username with `_Two` added.
8. [ ] **OWN:** Change the username to your original username in different capitalisation and save; then change it back to your original capitalisation and save.
9. [ ] **OWN:** Reload and check the exact capitalisation shown.
10. [ ] **OWN:** Open the account menu (your account icon) on desktop and at phone width (375 px).

## Expected

* Step 2: the name is shown as taken or the save is refused; nothing changes.
* Step 3: also refused as taken (names are not case-sensitive).
* Step 4: each of the four shows "That username isn't allowed." beside the field as soon as you pause or leave it, and **Save profile** stays disabled. Nothing is saved.
* Step 5: all three are acceptable (no "not allowed" message).
* Step 6-7: the new name is saved, survives reload, and works for sign-in.
* Step 8-9: case-only changes are allowed and the display keeps the capitalisation you saved, ending as your original username.
* Step 10: the top of the menu shows your profile image (or your initial if you have none) and your current username; there is no "Theme" label, and the theme switcher below it still works.

## Other users see

* Not applicable: single user.

## ACs covered

ACCOUNTS-7.1, ACCOUNTS-7.2, ACCOUNTS-7.4, ACCOUNTS-13.1, ACCOUNTS-18.1

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

* **Status:** MIXED
* **Date:** 12/10/26
* **Build:** 0.1.0
* **Device:** desktop
* **Tester:** Mark
* **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
* **Notes:** assmuncher didn't tell me it wasn't allowed, but it didn't save the profile. So that's a mixed pass/fail.
