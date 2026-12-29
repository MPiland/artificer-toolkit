# UAT-VTT_UI-10: What players see in light, darkness and fog

What a player sees on the live map follows light, senses, conditions and walls.

Level 3 (Core play) · Feature VTT_UI · Mode: Group (GM, P1) · Run after [UAT-VTT_UI-3](UAT-VTT_UI-3.md)

## Prerequisites

- The account **GM** exists and hosts The Campaign.
- The account **P1** exists and is seated as a player in The Campaign with Aria, a Dwarf (Dwarves have darkvision).
- Done in [UAT-SCENE-1](../SCENE/UAT-SCENE-1.md): "UAT Cavern" exists and is presented, with fog off.
- An Encounter is running with Aria and a Wolf, each bound to a token about 90 feet apart. The Scene has no lights.

## Accounts and windows

- **Roles used:** GM, P1
- **Windows:** Each role is a different person in their own browser, signed in to their own account.

## Steps

Mark each step: `[P]` passed, `[F]` failed, `[-]` not reached. Leave `[ ]` until run.

1. [ ] **GM:** Set **Scene light** to **Bright light**. **P1:** Confirm the whole map and the Wolf show, without the GM setting up any sight on Aria's token.
2. [ ] **GM:** Select Aria's token. Confirm its settings have no sight or vision controls.
3. [ ] **GM:** Set **Scene light** to **Dim light**, then **Ordinary darkness**. **P1:** Confirm the map follows each change without a reload.
4. [ ] **P1:** In darkness, confirm the ground beyond darkvision is faintly visible under a blue tint, the ground within darkvision is grey, and the Wolf is neither on the map nor in the Encounter's target list.
5. [ ] **GM:** Confirm the Wolf still shows on the GM's map.
6. [ ] **P1:** Move Aria until the Wolf is within darkvision. Confirm it appears on the map and in the list. Move away. Confirm it leaves both and the ground closes again behind Aria.
7. [ ] **GM:** Add a light beside the Wolf. **P1:** Confirm the Wolf appears and the ground near the light shows in colour, fading to dim. **GM:** Delete the light. **P1:** Confirm the Wolf disappears.
8. [ ] **GM:** Reveal the Wolf to players from the Encounter. **P1:** Confirm it is listed but not drawn on the map. **GM:** Hide it again.
9. [ ] **GM:** Add a magical darkness area over part of the map. **P1:** Confirm it is solid black, with or without darkvision.
10. [ ] **GM:** Set **Bright light** and give Aria the Blinded condition. **P1:** Confirm the map is black except Aria's own token. **GM:** Remove the condition. **P1:** Confirm the map returns.
11. [ ] **GM:** Create a homebrew condition whose rules suppress visual senses and repeat step 10 with it. Confirm the same result.
12. [ ] **GM:** Set **Ordinary darkness** and turn **Fog of war** on. **P1:** Move Aria through the cavern. Confirm fog clears only within her darkvision, walls block the view, and unexplored ground stays fully hidden.
13. [ ] **P1:** Move Aria on. Confirm the explored ground behind her shows the night tint.
14. [ ] **GM:** Preview Aria's view. Confirm it matches P1's map, then return to the full view.
15. [ ] **GM:** Turn **Fog of war** off, leaving **Ordinary darkness** on, then end the Encounter. **P1:** Confirm the map does not change: the ground within darkvision is still grey and the rest is under the blue tint.
16. [ ] **P1:** With no Encounter running, give Aria the Blinded condition on her character sheet. Confirm the map turns black except Aria's own token. Remove the condition. Confirm the map returns.
17. [ ] **GM:** Start a new Encounter with Aria bound to her token. **P1:** Confirm the map does not change.

## Expected

- The Scene light, lights, senses, conditions and walls decide the player's map; no token has sight settings.
- A creature the character cannot see in darkness is not on the player's map or in their lists unless the GM reveals it, and then it is only listed.
- Senses and conditions count with or without an Encounter; starting or ending one does not change the map.
- Darkness is a tint. Black is only magical darkness, unexplored fog and blocked sight.

## Other users see

- **GM:** Sees the whole Scene throughout.

## ACs covered

VTT_UI-10.1, VTT_UI-10.2, VTT_UI-10.3, VTT_UI-10.4, VTT_UI-10.5, VTT_UI-10.6

## Result

Fill this in after the run. Leave the other scenarios' blocks alone.

- **Status:** NOT RUN (change to PASSED, FAILED, BLOCKED or SKIPPED)
- **Date:**
- **Build:**
- **Device:** (desktop, tablet or phone; browser; real device or emulated width)
- **Tester:**
- **Failure details:** (which step, expected vs actual, exact message text, does it repeat)
- **Notes:**
