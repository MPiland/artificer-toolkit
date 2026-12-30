# UAT-VTT_UI-11: Pictures on tokens for players

Players see creature and character pictures on the tokens they can see, and nothing more than the GM allows.

Level 3 (Core play) · Feature VTT_UI · Mode: Group (GM, P1, P2) · Run after [UAT-VTT_UI-10](UAT-VTT_UI-10.md)

## Prerequisites

- **GM** hosts The Campaign. **P1** and **P2** are seated in it, each with a character that has a picture.
- A creature with a picture exists that the GM can add to an Encounter.
- An Encounter is running on a presented Scene in bright light with fog off. Both characters and the creature have tokens, and the creature is hidden from players.

## Accounts and windows

- **Roles used:** GM, P1, P2
- **Windows:** Each role is a different person in their own browser, signed in to their own account.

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

1. [ ] **P1:** Confirm P2's token shows P2's character picture. **P2:** Confirm P1's token shows P1's.
2. [ ] **P1:** Confirm the hidden creature is not on the map.
3. [ ] **GM:** Reveal the creature. **P1 and P2:** Confirm its token appears with its picture, without a reload.
4. [ ] **P1:** Hover over the creature. Confirm the card shows its picture and only the details the GM shares. Click the token. Confirm no stat block opens.
5. [ ] **GM:** Change what players see of the creature's hit points. **P1:** Hover again. Confirm the card follows.
6. [ ] **GM:** Set **Scene light** to **Ordinary darkness**, with the creature beyond every character's darkvision. **P1:** Confirm the token and its picture disappear. **GM:** Set **Bright light**. **P1:** Confirm both return.
7. [ ] **P1:** Reload the page. Confirm the pictures come back.

## Expected

- A picture shows on every token a player can see, and never for one they cannot.
- The card and a click give a player only what the GM allows.
