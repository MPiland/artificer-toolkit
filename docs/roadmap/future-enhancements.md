# Future enhancements backlog

> **Status:** proposed enhancements. The Post-launch section holds improvements that are deliberately deferred until after launch; everything needed for a competitive product before closed beta lives in the phase plans, not here.
> **Scope:** product ideas, model redesigns and interactive behavior that are explicitly out of phase

## Campaign Features (GM-directed)

Campaigns will support a campaign-level **Feature** concept that applies temporary grants to participating characters. This is intentionally separate from encounters, inventory, or core entitlement behavior.

### Why this fits later

- It should stay out of the core phase scope so Campaign and Encounter can ship with deterministic, small contracts.
- It creates a clean seam for future GM creativity without rewiring sheet/engine structure.

### Intended behavior

- A Feature is owned by a Campaign.
- A Feature can be declared as:
  - Campaign-wide (applies to all eligible participants), or
  - Character-scoped (applies to selected character(s)).
- A Feature can expose one or more grant packages. Grants can include:
  - feature-like permissions,
  - behavior flags,
  - mechanical modifiers,
  - or other explicit, versioned campaign mechanics.
- A Feature can define prerequisites (class, race, level, or other stable predicates).
- The feature evaluator applies grants when prerequisites are met.
- Granted visibility and effect are explicit and auditable.
- Granting or ungranting does not rewrite core character structure.

### Open questions

- Are grants only mechanical, only informational, or both?
- Should characters see grant sources in their sheet projection?
- Do we need grant expiration / session-bound grant windows in phase 1?

## Node-based Campaign management and authoring (user-requested 2026-09-27)

The user wants two React Flow features. Neither starts while ADR 0035 is in flight. Scheduling (user, 2026-10-01, superseding 2026-09-27): **both are pre-launch but post-beta.** They start once Phases 8.2 and 8.3 are done, and are worked while beta testers are being recruited.

- **Advanced authoring node editor.** Authoring is heavy, and a hard Advanced path could put off newer players who want to go beyond the Guided flow.
- **Campaign node map.** A competitor running a Kickstarter has a similar feature, so it must not drift far.
  - The Campaign entry kinds it needs (locations, NPCs, factions and their relationships) are designed together with the Q18 per-Campaign entries limit.

### Campaign management as a node map

GMs organize a Campaign as a graph: locations, NPCs, factions, handouts, Scenes and Encounters as nodes, with relationships as edges ("rules", "located in", "allied with").

- **Differentiator:** it is a visual board like LegendKeeper's and World Anvil's, but connected to live play. A node opens its Scene, starts its Encounter, or reveals its handout.
- **Needs:**
  - Campaign entry kinds for locations, NPCs and factions (the Campaign model has none yet; see the Q18 entries limit);
  - an edge model;
  - a counterpart that works on mobile and with keyboard and screen reader (a list or outline view), because a canvas alone is not accessible.

### Advanced authoring as a contextual node editor

This replaces the long Advanced authoring form with a mind-map editor. Selecting a node shows only the child nodes valid in that context, which is less overwhelming than a 12-step form. The Advanced form is retired only if usage data shows it isn't used.

- **Reuse:** authored forms are already backend-resolved node maps (`steps -> sections -> nodes`, ADR 0004). React Flow should render those same resolved nodes and their visibility and options rules, not a second model.
- **Needs:**
  - the same validation and TanStack Form state as the form platform;
  - a keyboard and screen-reader path;
  - mobile behavior;
  - usage analytics before the form is retired.

## Custom System vocabulary (user direction, 2026-12-27)

Authors can't add their own conditions, senses, skills or damage types. The old System page exposed them as raw definition documents beside Facts and Operations, so it was removed.

- **Design it around the author's goal:** "Make a condition" or "Make a sense" in the same guided forms as Spells and Feats, never a list of engine definitions or a JSON editor.
- **Reuse:** definition storage, drafts, publishing and the rules engine already support homebrew definitions.

## Help: definitions and how-to guides (user direction, 2026-10-13)

Scheduling: **during beta, last**. Testers start without help text, so their feedback shows where the app isn't intuitive; that feedback shapes what the help says.

- **Definitions in authoring.** Every authoring field and option (for example a sense's Illumination access: Magical darkness) shows a short plain-language definition on hover, keyboard focus and touch. Definitions are written once in a shared glossary keyed by vocabulary code; a test fails when a node-map field or option has no entry.
- **Help pages.** A searchable glossary drawn from the same entries, and step-by-step how-to guides for the main journeys: homebrew content (such as a custom sense granted by a feat), build a Character, run a Campaign session, prepare a Scene and run an Encounter.

## Work tracking after Phase 8 (user direction, 2026-10-26)

- **Hierarchy:** feature → PBI → task, plus a separate **bug** item type. A bug belongs to a feature (and names the PBI it regresses, when there is one), has a severity, and blocks that feature's UAT until it is fixed. A bug is never registered as a PBI.
- **UAT per feature, not per phase:** each feature owns written UAT scenarios: setup, ordered GM and player steps, expected results, and which steps a CI browser proof automates. The scenarios are written when the feature's PBIs are refined, so its acceptance is defined before the build, not at the end. A feature stays IN_PROGRESS until its scenarios pass and the owner accepts them; then it is DONE and promotable. UAT is not a PBI or task; the orchestrator runs it.
- **Independent features:** after Phase 8, features are vertical slices that work without other unfinished features; Phase 8's interconnected VTT work is the foundation they build on. Each feature is promoted to production on its own once its UAT is accepted.
- **Feature branches and staging:** a feature's PBIs merge to its own feature branch. The feature branch deploys to staging, which mimics production, and UAT runs there. Once the owner accepts it, the feature merges and promotes to production. An accepted feature may also ship behind a feature flag and stay off until a planned release; this adds to the flow and doesn't replace it.
- **Open before adopting:** there is one staging environment, so two features in UAT at once need a queue or per-feature preview environments. Staging is Convex Cloud, so each UAT deploy needs the owner's approval (ADR 0035) and counts against the free plan. A feature branch that waits on UAT rebases onto production before its staging deploy.
- **Journeys that cross features** (for example an Encounter that uses ATTACK and MOVE) belong to the feature that completes last, which reruns the earlier features' affected scenarios as regression.

## Data migrations before alpha (user approval, 2026-11-08)

Candidate, not yet registered. From the first real users on, every stored-shape change ships a migration (D196 ends then). CI proves each one on a throwaway backend: deploy the previous release, seed it, deploy the new code, run the migration and check the migrated rows. No local machine load. Needs launch-prep scoping: the migration tool (for example `@convex-dev/migrations`), how the previous release is chosen, and which seeded rows the check covers.

## Post-launch

- **Costly and consumed material components (D171):** authored `materialCost` and `consumed` fields on spells, checked against the caster's inventory and deducted on cast, for example Revivify's 300 gp diamond. Today the material description is shown only.
- **Give loot from a table (SCENE-4):** a "Give to…" action on a loot table entry moves the catalog item, or the coins, into a Character's inventory.
- **Failure outcomes on an authored check (RULES-2.T6e3b1a):** authoring lets a CHECK trigger hold only an ON_CHECK_SUCCESS path, so a failed homebrew check does nothing. Add an ON_CHECK_FAIL path through the node map, compiler and room, for example "on a failed Athletics check you fall and take 1d6".
- **In-app superadmin invitations (user request, 2026-11-03):** an admin page where a superadmin enters an email address and sends an account invitation through the same path as `authInvitationsCli:invite`, with a list of pending invitations to reissue or revoke. Until then, invitations are sent with that function from the Convex dashboard's Functions page (staging and production) or `apps/apis/scripts/convexRunLocal.mjs` (local).
- **Admin dashboard app (user request, 2026-12-27):** a separate admin app at `admin.artificertoolkit.app` that takes over Social moderation from `/social/moderation` and is the home for the superadmin invitations above and for setting roles, which today are Convex dashboard functions.
- **Mailpit for local email (user request, 2026-11-03):** run Mailpit as a container beside the local Convex backend and point the local email sender at its send API in place of the current sink (`apps/apis/tests/localEmailSink.ts`, read with `scripts/localConvexFixtures.ps1 -Action mail`), so local mail to any throwaway address is read in a browser inbox. Local only: staging and production keep real delivery through Resend.
- **Revisit Postgres behind the Session Durable Object (user note, 2026-11-03):** with rules and live state in the room (ADR 0035), Phase 8.1's slowness and ADR 0022's move off normalized hydration both trace to rules running outside the room, not to Postgres. A normalized Postgres store (Supabase or Hyperdrive from Workers) would give foreign keys, cascades, uniqueness and joins that Convex code hand-builds, at the cost of Convex reactivity for non-live screens, transactional TypeScript functions and convex-test. Revisit after beta if cost per player (PERF-2.T1 reads per session) or repeated Convex limit work grows. Retired SQL-era commits predate ADRs 0022–0037, so a return would reuse ideas, not code.
- **Fast follow: Character carried light (user ruling, 2026-11-10, SPELLS-4.T4d):**
  - **Problem:** Characters carry authored light that nothing resolves. Equipment light effects compile as REFUSED for Characters (`srdEffectCompile.golden.txt`), and only Creature feature light reaches the token (`actorLight.ts`). The GM places Scene lights by hand.
  - **Examples:** a Torch, a Lantern, and the Hooded Lantern's hood. The hood is description-only under D156 until this ships.
  - **Candidate direction:**
    - a lit or unlit state for each light item, held in Sheet play state;
    - authored alternate light profiles, such as the hood's dim light in a 5-foot radius;
    - token emission in the live session.
  - **Constraint:** one light-emission path shared with spell lights such as Light and Dancing Lights, so carried, spell and Creature light compose the same way.

- **Spell-slot exchange as an encounter action (user ruling 2026-11-16, QUALITY-15.T3q):** today Arcane Recovery, Natural Recovery and Font of Magic exchange slots through the EXCHANGE_SPELL_SLOTS Sheet command (Foundry parity), and the player tracks Font of Magic's Bonus Action. Enhancement: a RESOLVE_ACTION route with a slot-pick choice offer, a multi-slot consumption receipt with persistence and undo, a web picker, Font of Magic spending its Bonus Action, and a rest-window gate for the recovery features. Estimate 8-13. Seams: effectActionCompiler.ts, effectActionOutcomes.ts, encounterRuleCommands.ts, encounterActionChoices.ts, characterNativeActionResources.ts, the receipt in liveSessionEncounterAction.ts.

- **Builder spell picker filters and spell preview (user idea, 2026-11-30):**
  - **Today:** `CharacterSpellChoices.tsx` offers an All/Selected toggle and a text search over name and school. Each row shows level and school.
  - **Filters:** spell level and school, plus the existing search. Other facets (casting time, concentration, ritual, damage type) are candidates if lists stay long.
  - **Brief preview:** casting time, range, components, duration and a short description, shown without leaving the picker. Desktop shows it on hover or focus. Phones and tablets open it in a modal: long press is the shortcut (user idea), and an info control in the row is the visible way in, since a long press is hidden and conflicts with the browser's own long-press menu.
  - **Constraint:** the preview reuses the spell reader mapping (`SpellDetail.model.ts`), not a second summary of spell fields. Builder and Character edit share the one picker.

- **Import depth from other platforms (user direction, 2026-12-11, RELEASE-9):**
  - **Today:** `apps/web/src/imports` takes D&D Beyond character-sheet links and Foundry dnd5e files.
  - **Investigate:** how much more each platform exposes, including homebrew, campaign content and Roll20 exports.
  - **Landing page:** import stays off the marketing page until this is known. When it ships, the page should say "import your existing content" without naming any platform.
- **Marketing site pages (user direction, 2026-12-12, RELEASE-9):**
  - **Today:** the landing page has no FAQ section. A two-question FAQ was cut because it was too thin to earn a place.
  - **Later:** add a dedicated FAQ page once there are enough questions, plus About, Contact and Privacy (and Terms) pages, all linked from the footer.

- **Player-driven zone state changes (user ruling 2026-11-16, "GM now, player later"):** today the GM ignites Oil (IGNITE_ZONE) and destroys Prismatic Wall layers by command. Enhancement: the acting player lights Oil (spends an action, needs a fire source) and attacks or casts at a Prismatic Wall layer with the engine checking its destruction criterion. Needs zone targeting and action-economy rules. Estimate 5-8 over the GM commands.

- **Player dice styles (user direction, 2026-12-28):**
  - **Today:** every die uses the Forged style (SHEET-9). The models already keep body, edge, number and accent apart, so a style is a set of materials over the same models.
  - **Picker:** players choose a style and its body, edge, number and accent colours.
  - **Galaxy and clear resin:** clear dice with flakes in the resin, or with a galaxy or glitter core inside and metallic numbers. The player picks the core's colours. This needs a see-through body material and a core inside the same models.
  - **Premium styles:** paid styles at a small price. Card fees take about a third of a $0.99 sale, so compare packs or prepaid credit first.

- **Homebrew tag on Campaign listings (orchestrator proposal, 2026-12-28, not decided):** a GM marks a listing "homebrew welcome" and players filter Discover by it.

- **Marketing to paid GMs (user direction, 2026-12-28):** advertise the paid GM tier harder after launch.

- **Large-map speed check:** measure the live table on a big map with many tokens before any marketing copy mentions speed.

### Deferred edge cases (watch for in real use)

- **Failed-save choice on staying at 1 Hit Point and morale (RULES-9.T4a):** a creature with a use that turns a failed save into a success is not asked on the save that keeps it at 1 Hit Point instead of 0, nor on a morale save. The GM adjusts the result by hand. Fix if seen: hold those two saves for the same choice.
- **Failed-save choice in a zone an action pushes a creature into (RULES-9.T11):** when an action pushes a creature into a harmful zone, or a melee hit sets off the zone around its target, the zone's save is rolled and settled inside that action. A creature with a use that turns a failed save into a success is not asked about that save. The GM adjusts the result by hand. Fix if seen: hold the action for that save.
- **Cancelling a stale damage save drops the saves queued behind it (RULES-9.T12):** when one blow leaves damage saves waiting for several creatures and a Character's Sheet changes while its save waits, the GM's cancel drops that save and the other creatures' queued ones with it. The GM settles those by hand. Fix if seen: drop only the changed Character's save and ask the next one.
- **Reactions to damage with no acting creature (RULES-8):** a reaction to "a creature damages you" (Hellish Rebuke) is offered after another creature's action damages its holder. Damage from a zone, at the start of a turn or from moving through an effect raises no offer, so the GM adjudicates the reaction by hand there. Fix if seen: raise the damaged-by-a-creature moment from the zone, turn-effect and movement settlements, naming the effect's owner as the damaging creature.
- **Mixed damage saves after a player leaves (LIVE follow-up, m944):** when one attack leaves damage saves waiting for several creatures and one of them has left, the queue can still stick. Closing a Concentration save for a departed player leaves the spell running, and closing a move leaves the token where it stopped. Fix if seen: settle each waiting save by its own creature; end the spell when its save is closed.
- **Two Builder windows on one draft (UAT-BUILDER-2 script review, 2026-12-28):** both windows save to the same draft generation, so the last save wins without a warning. A window is refused only after the draft is finalized, discarded or reopened elsewhere. Fix if seen: compare a save revision and offer a reload.
- **Revoke a sent Campaign invitation (SOCIAL-1.T1, m922):** a GM has no UI list of invitations sent straight to a Campaign, so cannot cancel one; the backend `revoke` exists, listing invitations still show on the listing's Invitations tab, and unaccepted invitations expire (30 days at most). Fix if seen: a sent-invitations list with Revoke on the Campaign Party tab.
- **Released summons (QUALITY-15.T3x):** a creature that turned hostile keeps no 1-hour limit (the GM removes it); ending Concentration by choice counts as a break; casting Conjure Elemental or Conjure Fey at a higher slot does not raise the challenge rating offered; which elemental suits the chosen area is a GM ruling. Fix if seen: a released-creature lifetime; voluntary-end and upcast options.
- **Barkskin floor display (QUALITY-15.T3y):** the Character armor class breakdown shows no line for the floor (only the total reflects it); a Wild Shape form's floor is untested. Fix if seen: add a floor contribution line; a Wild Shape test.
- **Flesh to Stone (QUALITY-15.T3ad):** Greater Restoration on a target that is only restrained ends the whole effect; a Concentration break also removes a petrification another source applied mid-effect. Fix if seen: end only the restraint; track condition ownership per source.
- **Flaming Sphere riders (QUALITY-15.T3y5):** the ram when moved into a creature, steering over barriers and pits, igniting objects, its light and the unoccupied-space rule are GM rulings; the area is a 15-foot cube around the sphere. Fix if seen: author each rider.
- **Chat resend past the hydrate window (PERF-1.T17, ADR 0035 Amendment 33):** a tab that stays open and offline for more than 24 hours holding a committed but unacknowledged chat command, across a room epoch restart, resends a nonce the room no longer hydrates; the checkpoint refuses the duplicate nonce and the room closes. Pending chat commands live only in memory, so closing the tab clears it. Fix if seen: carry the epoch in `STATE_SYNC` so clients drop pending chat commands across epochs.
- **Proximity sight (QUALITY-15.T3v3b):** a proximity zone checks sight from the mover's position before the move, so a creature that gains sight of the zone only after moving is not checked. Fix if seen: recheck sight at each step of the path.
- **All-items proficiencies (QUALITY-15.T3ai):** the Sheet's proficiency edit panel skips all-items grants (no target id to adjust); the label reads "All shield equipment". Fix if seen: allow adjusting by category; plural category labels.
- **Oil ignition riders (QUALITY-15.T3w):** a zone that needs ignition and has a CAMPAIGN_MINUTES duration is refused (no SRD row has both); the undo error still reads "The zone changed since its DCs were set" for a reveal or ignition. Fix if seen: start the clock stamp at ignition; word the error by command.
- **Web unit lane "No queryFn" noise (PLATFORM-28.T8):** the Web unit tests log about 200 "No queryFn" lines from convexQuery keys (campaigns/queries:liveAuthority, account:rollPreferences); Storybook logs none. The story-fixture guard matches fixture modules by file name (*.fixture(s).ts(x)) and resolves imports by regex. Fix if seen: give the unit test query client a default queryFn; resolve imports with the TypeScript resolver.
- **Timed placed zones (QUALITY-15.T3ag):** a caster removed from or skipped in the Encounter never counts down its zone; a CAMPAIGN_MINUTES zone ends only with the Run (no clock pass reads its stamp); a zone that ends at its caster's turn start still applies its START contacts at that turn change; scaled durations stay indefinite. Fix if seen: dispatch SOURCE_DEPARTED to zones, include placed zones in the clock-expiry pass.
- **Create Whirlwind riders (QUALITY-15.T3t):** Concentration is not authored on the SRD row, so the whirlwind lasts until escape, the GM ends it or the Encounter ends; an effect's source cannot free a captive from its own effect (the SRD says "a creature" can); rescuer reach is fixed at 5 ft (no actor reach model); a freed creature is not moved to the nearest space outside. Fix if seen: author Concentration in the source row, allow the source in findEncounterRescues for effects (not grapples), and read reach from a future actor reach model.
- **Backend story Convex clients stay open (PLATFORM-28.T9):** each backend story's Convex client is not closed on unmount, so a Storybook run logs about 350 Unauthenticated lines from earlier stories' subscriptions. Harmless to results. Fix if seen: close the client in the story decorator's cleanup.
- **Grant replacement on non-action damage roots (QUALITY-14.T2e2f1):** when a damaged-triggered passive grant has a replacement policy, the action path ends the same source's grant on another holder (`replacedEffects`), but Cleaving, movement contacts and spatial damage drop it, so both grants stay. No SRD grant reaches this. Fix if seen: carry `replacedEffects` through `cleavingDamageEnds`, `movementContactDamageEnds` and `spatialDamageEnds` and release them in persistence.
- **Releases between overlapping turn zones (QUALITY-14.T2e2f4):** a holder caught by several turn zones raises once per zone, but its releases apply after all zone applications in one mechanics batch, so an effect the first zone's damage ended (Sleep's Unconscious) is still held when the second zone's save resolves. Needs two damaging zones overlapping a holder with a damage-ended effect. Fix if seen: put each zone's releases in its stored zone-execution evidence and relax the one-chained-batch-per-creature refine.
- **Movement reaction OPTION edge cases (QUALITY-18.T3c):** an OPTION answered while the move's Scene is no longer presented goes through the Encounter path (`readReactionSceneContext` reads the bound Scene regardless), so the child can commit and the resume retries on the alarm until the Scene is presented again; `recordMovementReactionChild` does not revalidate the option's source, single-use item or target policy (the child's own admission refuses and the whole answer rolls back); a departed mover's check answer and resume are untested. Fix if seen: refuse OPTION with `SCENE_NOT_PRESENTED` in `executeRoomMovementReactionChild` (needs a room fixture that keeps the pending move across a Scene change) and add the refusal proofs.
- **Ray-list incoming gate edge cases (QUALITY-13.T1c5a):** save-based chosen lists are not gated per entry; a forced-movement collision in the same list as a lost ray and a caster toggling auto-roll mid-list are untested; rule overrides and `actsAgainstEnemy` read only kept rays. Fix if seen: extend the per-ray gate step in `nativeAreaRayAdvance.ts` to save entries and add the combination proofs.
- **Held-action reaction child edge cases (QUALITY-18.T3d):** the resume exemptions for a changed source or target apply only when the reactor is that source or target (`reactedUnderAwaitedChild`), so a third party's child that raises a root changing them makes the resume throw; a homebrew `ATTACK_ROLL_BY_OTHER` reaction with a die and a DAMAGE outcome is not offered; a held action whose attacker died resumes (admission skips the defeated check). No SRD fixture reaches these. Fix if seen: widen the exemption to any committed child under the awaited parent and diagnose the offer filter.
- **Movement damage ends settle at the move's end (QUALITY-14.T2b):** an effect a zone's damage ends stays on its holder until the move ends (a move left PENDING ends nothing until it finishes; a voided move ends nothing); an effect gained mid-move from a reaction child can be ended by earlier zone damage; a forced move whose zone damage ends an effect refuses its revert. Fix if seen: release inside the move at the contact once the spatial receipt timeline allows non-SPATIAL steps between contacts, and filter ends by the effect's start relative to each contact.
- **GM void of a held move after its reaction child committed (QUALITY-18.T4):** the window exists only when the room's resume failed, so the alarm resumes the move; today the void is refused with `DECISION_REQUIRES_ANSWER` (`classifyRuleOccurrenceVoid` in `occurrenceVoid.ts`). Fix if seen: a cascading void that undoes the committed child as one undo, refunds the reaction and releases the move to its CHOICE with a GM `REACTION_CHILD_RELEASE`, routed off the Scene decline path.
- **A reaction that moves the mover at a movement contact (QUALITY-18.T3):** the leave-reach contact sits on a cell edge and forced movement needs grid-aligned tokens (`roomActionForcedMovement.ts`), so the whole OPTION is refused and rolled back and the choice stays open. Today a reaction with a push rider cannot be taken at a movement contact. Fix if seen: a displaced-mover stop in `evaluateEncounterMovementActionResponse` with the path-point checks relaxed for `REACTION_CHILD_RESUME`, plus a snap rule for off-grid forced movement.
- **Turned ray inside an area-bound list (QUALITY-13.T1c5b):** a ray turned at an incoming ward is checked for immunity and the list's reach overrides like a single attack, but not for being inside the area a list is bound to. Needs an area-bound ray list plus a failed ward and a retarget outside the area. Fix if seen: run the list's area membership check on the chosen creature in `answerAreaRayRetarget`.
- **Feature-borne ward success grants in persistence (QUALITY-13.T1c5d):** a ray's ward success immunity is re-derived from the holder's stored effects in `areaRayWardImmunity.ts`, but a ward carried by a held feature (no persistence grant fold) is only constrained by count, source and holder; the Worker still re-derives it at commit. Needs a trusted Worker to forge a feature ward's immunity. Fix if seen: a persistence grant fold for feature-borne wards shared with the Worker's `passedHeldWard`.
- **Known flake: live ticket admission refill (2026-11-14):** `liveSessions/authority.test.ts` "limits ticket admission per user and refills the burst over time" failed once on ci/merge-m750 (Tests 43573900911: the admit at +2000 ms was rejected with `retryAfterMs: 1`). 25 local repeats passed, and a probe showed the limiter reading only the frozen fake clock with exact retry values, so neither a real-clock leak nor a float boundary was reproduced. If it recurs: run CI with a Date.now()/retryAfter probe in the test.
- **Reactions that aim an area (QUALITY-15.T3e, retired 2026-11-16):** a reaction authored with an area target (a homebrew "when an ally is hit, burst around it") is refused at compile ("aims no area"); no SRD reaction does this, the room offers reactions only to Characters, and system trigger admission (`systemTriggerAdmission.ts`) admits only actor targets. Fix if seen: give reaction offers on a pending action the Legendary Action area-aim contract and picker, and widen trigger admission to an area aim, proved by a reaction authored from core options.
- **Timeout sweep returns at the first owed resume (QUALITY-18.T3):** `roomReactionTimeout.ts` returns the first owed resume with `answerBy: 0`, so other Runs' timed declines wait one alarm pass (or `alarmRetryMs` per attempt while a resume keeps failing). Needs two ACTIVE Runs with pending decisions in one room. Fix if seen: keep sweeping after an owed resume.
- **Two HP-zero passives on one holder (QUALITY-11.T2):** a defeat-raised passive still compiles with an ACTION activation, which the bounded-shape check needs, so a second HP-zero passive on the same creature would hit `ACTION_ECONOMY_UNAVAILABLE`. No SRD creature carries two. Fix if seen: exempt system-raised children from action economy at admission, as start-of-turn passives are by compiling FREE.
- **A summon advance skips the rule raise (QUALITY-11.T1b):** `settleTurnStart` in `roomEncounterAfterCommit.ts` runs `raiseTurnStart || raiseRules`. When a system advance past an ended summon starts a turn that raises a start-of-turn root, a massive-damage failure auto-rolled in the same advance loses its rule action. Rare: it needs the optional rule, a summon ending on its own turn and a regenerating next actor. Fix if seen: run both raises, then OR the results.

- **A dropped DECLINE audit still resumes (QUALITY-13.T1a2):** an audit removed from a pending OUTCOME whose decision did not change the outcome (a declined Legendary Resistance) is not refused, because the rebuilt OUTCOME matches. The pending context is server-stored, so only audit data is lost. Fix if seen: require every retained audit the OUTCOME was sealed against, declined or not.
- **A system root's parent keeps its pre-commit reactions out of the undo (QUALITY-8.T1c1):** when the Run's last action is a non-REACTION rule-raised root (a defeat trigger), the reactions chosen against its parent before the parent committed are not grouped with it. Rare (a defeat trigger raised by an action that also drew a reaction, then undone). Fix if seen: group the parent's own reaction children when the parent joins the group.
- **A counter child that owes both a trigger check and a ward save is asked only the trigger check (QUALITY-9.T1b2):** rare (a counterspeller warded against the caster). Fix if seen: chain the ward gate after the trigger gate on the child.

- **Reaction child commits but the room stops before resuming its parent (QUALITY-8.T1b, D219):** the attack stays pending with its reaction committed and nothing resumes it; the GM voids it, which also undoes the reaction. Needs a room crash between two commands of one turn. Fix if seen: on room load, issue `RESUME_ACTION` for a pending action whose reaction child committed and was not resumed.
- **Sheet death saves add no granted dice (QUALITY-10.T2 review, 2026-11-11):** a death save rolled from the Sheet does not add dice that an effect grants to saving throws (for example Bless), while Encounter saves now do. Pre-existing and rare (a dying Character under such an effect); the player can add the die by hand. Fix: build Sheet death saves from the same d20 added-dice graph as Encounter saves.
- **Class publish scans that still grow with Homebrew (PERF-5.T1):** a Class publish reads only the roots its draft names, except in two option reads whose predicates name no root. Each reads one root and one facts document per visible root of its kind:
  - Equipment narrowed by property (`equipment_properties`) reads every visible Equipment root. Properties are arrays, so no index narrows it.
  - The RESOURCE facet selects `class_resources` ids, which are not root keys, so it reads every visible Class root.
  - The Bard (763 references) commit reads 1,208 documents (3.0 MB) under the SRD; each new visible Equipment or Class root adds about two. The 500-root-per-kind guard fails the publish before Convex's limits.
  - Fix if real catalogues approach that guard: index the property and resource memberships as their own rows.
- **Sheet store facts cost (RELIABILITY-21.T33, measured 2026-11-07):** with the party's stores serialized and their inputs read once (D215), most of a queued store's time is rule evaluation inside `loadCharacterSheetFacts`. Measured on CI over 36 full derives (run 42389041471, ms, p50 / p90 / max): wall 301 / 976 / 1102, facts 105 / 318 / 448, fingerprint read 40 / 138 / 256, writes 26 / 95 / 121, panels 13 / 35 / 96, preparation 2 / 33 / 69, viewer projection 7 / 17 / 18, serialize and checksum 2 / 6 / 6. Those numbers came from parallel stores; contention multiplied facts and unaccounted time 3 to 5 times. Staging judges speed under real load (D214). Fix if staging shows stores near the 1 s limit: cache evaluated rule state per System and source revision, or split the facts load.
- **Duplicate reads left in shared Sheet code (RELIABILITY-21.T33):** the queued store still reads a few rows twice through code it shares with other callers. Source access (`readCharacterSources`: Campaign authority and the assigned Character) re-reads the assignment, the route and the Character, and the preparation manifest (`readContentSnapshotManifest`) re-reads the content head. Each re-read is one small indexed row. Fix together with the facts cost above if it matters.
- **Fenced live epoch loops instead of failing closed (RELEASE-8.T8 diagnosis, 2026-11-07):** when a room's journal still holds an ACTIVE epoch that Convex has already replaced, each admission flushes a checkpoint under the old epoch. Convex rejects it with a 409 (`stateHttp.ts:134`), and the room closes the socket without logging anything (`roomAdmissions.ts:283-288`). The client then reconnects with a ticket for the new epoch, and the cycle repeats. No room path treats "my ACTIVE epoch was fenced" as final. Reaching this needs two Durable Object storages for one Campaign on one Convex deployment, for example local worktrees with separate `.wrangler/state`, or a second Worker environment sharing a Convex deployment. One lost storage recovers normally. Production frequency is about zero. Fix if a shared-Convex environment appears: discard the fenced journal, log the loss, and adopt the replacement epoch, or fail closed.
- **Roster class label lags a published Class rename (PERF-6.T2, 2026-11-08):** the party roster reads the class summary stored on the Character play record (`campaigns/characterBasics`), written whenever the Character is evaluated and written. When an author renames a published Class or subclass, a Campaign roster keeps the old label for each Character until that Character's next write (any Sheet or Builder change). Rare (a rename of content already used in a Campaign) and cosmetic; the Sheet itself shows the new label. Fix if it matters: rewrite the stored summaries of Characters that reference the Class when its publication changes the label.
- **Spell unshare scans the whole party inventory (PERF-6.T6, 2026-11-08):** an EQUIPMENT unshare reads only the party rows holding that Equipment (`by_campaignId_equipmentId`), because acquired rules pin only their own Equipment. Any held Equipment can grant a Spell, so a SPELL unshare still reads every `campaignPartyItems` row of the Campaign (`retainCampaignEquipmentRules`). That costs about one read per row, plus one rules capture for each distinct Equipment held. The removal transaction's 200-read budget holds up to about 110 party rows. A larger party overruns the budget but stays far under Convex's limits, and a Spell unshare in a party that size is rare. Fix if real parties approach it: index each party item's Spell sources as their own rows, so a Spell loss reads only the items that draw on it.
- **Ticket admission rate-limit test flakes at the refill boundary (RELIABILITY-21.T33, 2026-11-07):** `authority.test.ts` "limits ticket admission per user and refills the burst over time" (30 a minute, burst 10) occasionally gets RATE_LIMITED on the admission it expects to pass, at the exact refill boundary. It failed once in Tests on `51e0b11f5` and passed on rerun. Test timing only; the limiter is not involved in the Sheet change. Fix if it recurs: drive the refill from a fixed clock instead of wall time.
- **Deleted account's other tab logs an Unauthenticated query error (m662 journeys, 2026-11-08):** after an account deletion, a second open tab of that account can run `accountEntitlements:get` once more before its session revocation lands, so the query throws `Unauthenticated` and the console logs it before the tab redirects to sign-in. It failed the `account-deletion-browser` journey once in merge batch m662 (Browser journeys 42521151283) and passed on the slice alone (42523388871). Cosmetic: the tab still ends on sign-in. Fix if it recurs: make signed-in-only queries return an empty result once the session is gone, or stop their subscriptions when revocation starts.
- **Spell picker and the turn casting limit (SPELLS-31.T5h-3):** the picker does not preview the limit. The caster sees the overridable warning when they cast.
- **Hand-rolled table dice on TEST phases (SPELLS-4.T2ps-d1):** table dice in a TEST phase stay System-rolled (D170 style). Letting a player roll them by hand is a later option.
- **Held die on a sight-governed attack (SPELLS-31.T4c2b):** an attack against an unseen or hidden target skips the after-roll window, as sight-governed saves do. The die stays unspent.
- **Capacity use on a spell-slot on-hit rider (SPELLS-12.T2b):** a SPELL_SLOT on-hit rider can skip the capacity use. Rare; correct by hand.
- **Open Hand push distance (SPELLS-31.T4l2b):** the push is exactly 15 ft where the rules say up to 15 ft. The GM moves the token back if the Monk wants less.
- **Granted action option ids in authoring (SPELLS-31.T4l2b):** `GRANTED_ACTION_OPTION` asks for Effect ids as text. A homebrew author would be better served by a picker.
- **Open Hand on a normal attack after early Flurry (D206):** a Monk who uses Flurry before finishing the Attack action gets the Open Hand choice on the remaining normal attack, because a strike counts as a Flurry strike while an offer is held. The table decides. A "Flurry strike" pick on the attack command would enforce it, at about +2 size.
- **Defeat rewards outside the action path (SPELLS-31.T4i2):** Dark One's Blessing gives its temporary hit points for kills from the holder's own actions and Cleaving. A kill from a movement reaction, a basic action, a contest, or a zone on a turn gives none. The GM adds them by hand.
- **Multiattack on a group token (D205):** a group makes one attack per creature, so four black bears make four attacks rather than eight.
- **Monk holding a one-handed non-monk weapon (D205):** a Monk attacking with a monk weapon while also holding, say, a Longsword keeps Martial Arts, though the rules take it away. Fixing it needs a new predicate.
- **Group count on Sheet Extras (D205):** the Sheet's Extras show no group count. The count shows on the token.
- **Reaction Concentration cast with two held (D204):** a reaction cast of a Concentration spell at capacity with two spells held is refused, because that path carries no replacement choice. The player can end one first. Accepted by the user on 2026-10-31.
- **Conjure upcast count (D204):** the higher-slot multiplier isn't applied at cast, so the GM raises the group count afterward.
- **Careful Spell on the roll card (SPELLS-31.T5g2):** an auto-succeeded save shows no annotation saying why, because the card's rule-check union has no member for it. The result is still correct.
- **Result window on zone saves (D203):** a Bardic Inspiration-style die can't be added to a zone or forced-movement save, because those stay system-rolled under D170 so a mover never waits on another player. Accepted by the user on 2026-10-31.
- **Doomed summon at an each-round wrap (SPELLS-35.T3b):** with EACH_ROUND initiative, a summon whose carrier ended just before the wrap can still be rolled into the next round, then acts as first and is removed when its turn ends. Accepted by the user on 2026-10-30.
- **Builder shell remount on draft open (RELIABILITY-10.T1c):** panels survive a draft opening, but the shell remounts once, so rail scroll and focus reset. Keeping them needs the form, autosave and evaluation hooks to accept a null draft. The create flow also remounts, through its `/edit` navigation.
- **Ending effects on chosen-creature lists (SPELLS-4.T2n3):** END_EFFECTS is refused on CHOSEN_CREATURES targets (effectActionCompiler.ts offList) and the Worker end-effects plan handles one target, so Heroes' Feast's "cured of poison" on its partakers is a GM ruling. A partaker still poisoned when the 10-minute feast resolves in a Run is rare, and the GM ends the condition from the Sheet. Mass Heal's cures are the other case.
- **Pool division among chosen creatures (SPELLS-31.T4n):** Preserve Life (5 x cleric level, each creature healed to at most half its hit point maximum, no undead or construct) and Mass Heal's 700-point pool are GM rulings or uncompiled, because no engine piece divides a hit-point pool among a chosen set of targets with a per-creature cap. A pool-division engine piece (the caster splits the pool at cast time, the engine clamps each share to the cap and the target exclusions) would author both from core options; see `rules-2-t6e-refusal-classification.md:131` for Mass Heal. Rare: a Life Cleric uses Channel Divinity on it a few times a day and the GM can apply the split by hand.

- **Creature start-of-turn auras spare no ally and no non-humanoid (SPELLS-33.T4pr):** Fear Aura, Stench and Horrific Appearance are passive source zones that catch every occupant at the start of its turn. The pit fiend's hostile-only wording, its incapacitated switch-off, the sea hag's humanoid-only and avert-your-eyes wording, the darkmantle's dispelling of low-level light, and the Whirlwind's carry and end rules stay in the Feature descriptions and GM rulings. Siege Monster and Web Walker are GM rulings, since the engine has no object-damage multiplier or zone movement exemption by source. Revisit if tables report allies frightened by a pit fiend.
- **Spell slot exchange limits (SPELLS-31.T5j):** the engine does not enforce four limits.
  - A pool-mode action cannot also spend a charge of its own.
  - `RECOVER_SLOTS` accepts pact slots too, which matters only for multiclass characters.
  - Arcane and Natural Recovery are not restricted to a short rest.
  - The Sheet's "use one charge" control can spend the Arcane Recovery charge without recovering slots.

  The GM judges or corrects each by hand. The fixes:
  - a slot-kind filter on the outcome;
  - a rest-window gate on the action;
  - hiding the plain charge control for exchange actions.

- **Fiendish Resilience outside a room (SPELLS-31.T5k):** the pick runs only in a live room, because the Sheet has no out-of-Encounter action for it. `SAME_EFFECT` also ends that Effect from any origin, not just this Character's. Both are rare. The fix is a Sheet path for self END_EFFECTS outcomes.
- **Grappler Pin as a mutual-condition outcome (Q30, 2026-11-13):** the Grappler feat's Pin (both the grappler and the grappled creature become restrained) is description-only with a GM ruling. It is rare in play. The fix is a generic outcome that applies one condition to both the actor and a related creature and ends both together, authored from core options.
- **Typed unauthenticated error for queries (RELIABILITY-24, 2026-11-13):** queries that lose their identity throw a plain `Unauthenticated` error, and each surface handles it on its own. RELIABILITY-24.T1 fixed the known crash by leaving the signed-in tree before clearing the cache. A typed `ConvexError` code plus one query-layer policy (redirect to sign-in, no error boundary) would cover routes that are not under `_authed`. Do it if another identity-loss error shows up.
- **Account deletion with an already removed auth user (RELIABILITY-21.T22):** if the provider account is removed outside the deletion flow, the job retries its ACCOUNT step hourly (backoff cap) forever. Only dev tooling does this. The fix is to treat a missing auth user at ACCOUNT as done and retire the job.
- **Condition held on entering an immunity aura (SPELLS-31.T4r):** an occupant condition-immunity aura (Aura of Courage, Aura of Devotion) refuses new applications of its conditions but does not suppress one the creature already holds when it enters, or when the source wakes. In SRD play the frightened or charmed creature is usually already beside the paladin, and the GM can end the condition by hand. The fix is to suppress held conditions while the aura holds the creature, through the condition-mechanics fold.
- **Dislodged climber with no free square (MOVE-4.T3a):** a dislodge that wins when no free square lies 5 feet from the target leaves the climber where it was. Its space then overlaps a target it no longer clings to. This is rare and the GM can move the token by hand. The fix is to fall back to the nearest free square.

- **Session notes creator shown before notes load (RELIABILITY-21.T12):** CampaignSessionNotes shows "Add your section" while its sections are still loading, the same layout that made the Campaign notebook push its form out of view. No flake has been seen there. The fix is the notebook's: show the creator after the first page loads.
- **Woken room restore after a Scene presentation (RELIABILITY-21.T7):** a Scene presentation bumps the Convex PLAY revision, but the room's `applyPlay()` keeps its old `revisions.play`, so a woken room can fail its Scene restore with RulesRevisionChangedError. It recovers on the next admission. The fix is to advance the room's play revision when it applies the presentation.

- **Cover on paths without a Scene (SPELLS-14.T2):** automatic cover is read only where the Worker has the Scene, for attacks, spells, areas and opportunity attacks. Three paths apply no cover: a spell attack resumed after a Counterspell pause, an area's collision revalidation, and other reactions. All three are rare. The GM can adjust by hand. The fix is to pass the Scene's cover reader into those resume paths.
- **Area attacks do not mark under Marking (ATTACK-13.T3):** an area action with an attack roll (rare in melee) gives no mark, because its targets settle in one command and each would replace the attacker's mark against the effects held before the command, leaving several marks from one attacker. The GM marks by hand. The fix is to apply area marks after the command's grants settle, keeping only the last target's.
- **Massive damage from forced-movement damage (ATTACK-16.T1c1):** damage a creature takes during forced movement (falling, a hazard on the path) goes through the movement damage chain, which holds only Concentration saves, so it never owes a massive-damage save. Attack, area, cleave and turn damage all do. A single movement hit of half a creature's maximum hit points is rare, and the GM can apply System Shock by hand.
- **Incoming damage reduction on a multi-type hit (SPELLS-31.T5b):** an INCOMING_DAMAGE REDUCE (Deflect Missiles) reduces only the attack's primary damage, before halving and resistance; a reduction larger than the primary damage does not spill over to the attack's other damage types. A ranged weapon attack with a second damage type is rare (a flame tongue thrown weapon, a creature's poisoned arrow). The GM takes the rest off the other type. The fix is to spread the remaining reduction over the other damage proposals in order.
- **Source backfill near the 1s mutation limit (SPELLS-4.T2lb2d):** `content/sourceMigrations` rewrites one root per mutation, and the largest roots (Barbarian, about 123 KB) take about 260 ms cold in Node. 80% of that is the `authoredDocumentVersionSchema.parse` at `apps/apis/convex/content/sourceMigrations.ts:22`, which may repeat the write path's own validation. On the local backend a run timed out at 1s. It only matters when stored sources go stale; pre-launch, a reseed replaces them. If it recurs, drop the extra parse or split the largest roots.
- **Standing effect its System can't build (SPELLS-31.T4k2d1):** the Sheet lists standing effects from their sources without compiling them. A standing effect whose System has no plan for it would show "Ended until <rest>", but no rest would ever turn it back on. No current data hits this. The fix is to have the Sheet listing skip sources whose plan fails to compile, matching `characterStandingEffects`.
- **A Creature's derived-DC incoming attack gate (SPELLS-31.T4k2d2):** an INCOMING_ATTACK_GATE whose save is DERIVED_DC reads its owner's proficiency bonus from the Character derived stats (`incomingGateSaveDc`), which a Creature lacks, so an attack on a Creature holding such a ward is refused ("The owner of the incoming attack gate has no save DC"). No SRD Creature authors one (Tranquility is a Monk feature; Sanctuary and Nature's Sanctuary use the spell save DC). The fix is to feed a Creature owner's challenge-rating proficiency bonus into `incomingGateSaveDc`.
- **Speed Factor and undeclared basic actions (ENCOUNTER-4.T1):** basic actions (Dash, Dodge, Disengage and others) can't be declared, so enforcement doesn't cover them. A creature could declare a light action for its initiative bonus and then Dodge. The gain is small and the GM sees the declarations. The fix is to make basic actions declarable and enforce them like any other declared action.

- **A conjured creature outlives its carrier until the next Encounter command (SPELLS-4.T2v2a2c3):** the sweep that removes a conjured creature whose carrier effect ended runs after Encounter commands and standalone Sheet commands. Voluntary movement (a removal there would change the Scene after its frozen prediction) and actor departures do not sweep, so a carrier those paths end leaves its creature on the Scene until the next Encounter command, which removes it. Rare, and recoverable by that next command.
- **Two Concentrations after an Encounter carry-over (SPELLS-34.T1):** a Concentration carried onto the Sheet from an Encounter and a Concentration summon cast on the Sheet can coexist, and the overview shows the carried one. It needs a Concentration spell still running when the Encounter ends, then a second Concentration summon cast outside it. Rare, and recoverable: the player ends one with End Concentration.
- **Repeat saves triggered by damage taken during movement (SPELLS-4.T2m1b2c):** per-step movement damage (zone and hazard contact) settles through `MovementConcentrationSettlement`, whose children are Concentration CHECK and END only, so it raises no effect repeat save. A damage-triggered repeat save (Hideous Laughter) sits on a creature that rarely moves on its own, so it only meets this through forced movement into a zone. The GM adjudicates the repeat save. Movement Concentration saves are proven by `nativeMovementEvidence.test.ts` and `nativeRoomForcedMovementZones.test.ts`.
- **Two consequence roll offers for one push (ATTACK-15.T1g):** contacts along a forced move settle under the internal Scene move command, not the action's. When an action both meets an offer trigger itself (a critical hit) and pushes the Character into a zone that drops it to 0, the GM gets two offers for one blow instead of one (Ruling C). This needs a crit push into a damaging zone on a Character with Injuries on. The GM can decline the extra offer.
- **Evasion against a fixed-amount zone save (SPELLS-31.T5a):** a zone or recurring effect whose save-for-half damage is a fixed amount, not dice, compiles no save-damage multiplier, so an Evasion holder takes the ordinary half or whole amount. No SRD zone authors one; a homebrew one would need it. The GM adjusts the damage. The fix is to give the combined test graph's fixed-amount proposals the same multiplier node its dice proposals get.

- **Message's casting time and duration swapped in the corpus (SPELLS-4.T2g1 review):** `packages/source-data/src/srd/spells/message.ts` authors a 1-round casting time and an INSTANTANEOUS duration; the SRD has a 1-action casting time and a 1-round duration. The outcome is a manual-adjudication prompt, so play is unaffected beyond the reply window.

- **Nested save skipped by a branch gate (SPELLS-33.T4i3d):** a gated nested-save band rolls the save even for targets the gate excludes (e.g. a target over the HP band), then discards the outcome. Rolling the save only for in-band targets would need the gate evaluated before the d20 node; no SRD content is affected.

- **A drag stops when the dragged creature drops (SPELLS-4.T1k):** a zone that drops a dragged creature to 0 HP or stops its movement ends the whole drag where it happened. The rules let a grappler keep dragging an unconscious creature. It is rare, and the grappler can move again to carry on.
- **Daylight under a roof (D189, SPELLS-33.T6d1):** a daylit Scene has no roofs or interiors, so a creature in a torch-lit room on a daylit map counts as in sunlight. The GM can rule it or clear the Scene's daylight flag; modelling covered areas would need a roof or interior region on the Scene.
- **A live lock lost in a reclaim race (PLATFORM-13.T19):** in `Enter-ValidationLock`, if a waiter moves a lock aside, finds its owner alive, and cannot move it back because another waiter took the path meanwhile, it deletes the aside file. The live owner then runs without its lock file, so two batches can share a lane once. It needs two waiters and a live owner inside the same few milliseconds.
- **A cure does not end a condition's effect early (D172, SPELLS-33.T4i3e):** a cure or a GM edit that removes a condition does not end the active effect that applied it, so the effect's linked dependents keep running, for example a Giant Centipede's paralysis after its poison is cured. The GM ends them by hand. Effects that expire or end on their own triggers already end their dependents.
- **Greater Restoration does not end attunement (D174, SPELLS-4.T2f):** the clause that ends one creature's attunement to a cursed magic item is description only, because Encounters do not track attunement. The GM ends it by hand. It is rare.
- **A monster caster cannot roll Dispel Magic's ability check (SPELLS-4.T2f1b2):** the check against an effect above the slot level freezes its d20 from Character facts, so a creature casting Dispel Magic is refused when a higher-level effect needs the check; lower-level effects still end. The GM rolls and ends the effect by hand. Monster casters dispelling above their slot level is rare.

- **Haste's lethargy timing (SPELLS-4.T2l-a):** the follow-on grant lasts one end of the holder's turn. A Haste that ends during its holder's own turn (Concentration dropped mid-turn) lets the lethargy end at the end of that same turn, instead of the holder's next. The rules text is "until after its next turn"; it is rare, and the GM can end the lethargy by hand. Related, latent: a follow-on created during the outgoing boundary's turn effects could tick once before `persistEncounterGrantTicks`; `documents.ts` deletes a form-holding effect row directly, bypassing the `onEnd` seam; only the first `MODIFIER_GRANT` contribution's `onEnd` is read. No SRD effect triggers any of these today.

- **Assisted Concentration prompts during forced movement (D170, SPELLS-4.T1j):** zone dice and the Concentration saves they cause during a push or pull are system-rolled. That is the same mid-commit rule as D153. A manual-roll player gets no prompt for them.
- **Roll influence on on-hit repeat saves (RULES-2.T6d1):** a plain on-hit follow-up repeat save ignores the authored `repeatRollInfluence`, as it did before the lifetime refactor. No SRD content authors one; homebrew that does gets a plain roll.
- **Vampire sunlight and running water (SPELLS-33.T4i1):** Vampire and Vampire Spawn Regeneration stop in sunlight, and the Vampire's also on running water. There is no light or terrain model for either, so the trait will heal regardless. The GM withholds the heal by hand.
- **Roof and indoor daylight (SPELLS-33.T6d1, D189):** a Scene is either daylit or not; a square resolves daylit when the Scene's `daylight` is on and the square is BRIGHT. There is no roof or indoor daylight model, so an interior lit by a torch on a daylit map reads as daylight. The GM's call: turn daylight off, or fix the lighting.
- **Creature sight-based Perception checks (SPELLS-33.T6d1):** Sunlight and Light Sensitivity author Wisdom check disadvantage, but no Creature Perception roll exists (Creature ability checks roll only in contests), so that half has no live effect. The GM applies it by hand.
- **Initiative-roll restores outside the start roll (SPELLS-31.T5o):** a Reinforcement that rolls initiative mid-Run gets no `ROLL_INITIATIVE` restore, and creature-feature and equipment `ROLL_INITIATIVE` passives are inert (only Character features restore). A restore sharing a turn commit with concentration cleanup is untested; a code read finds at worst an extra stream-version increment or a visible version rejection, never a silent wrong write. The GM adjusts the pool by hand.
- **A check action ending a condition-owning effect (SPELLS-31.T5n):** `ON_TAKE_ACTION` ends effects on check actions such as Hide, but refuses one that owns a condition (the check path has no holder batch to release it), so One with Shadows' Invisibility survives a Hide. The GM ends it by hand.
- **Creature long rest recovers hit points and Hit Dice (SPELLS-33.T3c3):** the GM's creature rest resets feature charges and spell slot rows only. A long rest that should also restore hit points leaves them as they were, so the GM sets them by hand. Recovery would follow the Sheet's long-rest rules for Characters.
- **Target creature-type and ability-score gates (SPELLS-4.T2m1):** `allowedCreatureTypeIds` filters targets by creature type, but nothing filters by ability score. Animal Friendship (fails against Intelligence 4 or higher) and Hideous Laughter (not affected at Intelligence 4 or lower) stay description-only for the score, and Finger of Death's humanoid check shares the gap. The GM refuses an ineligible target; a generic target-fact gate (creature type and ability score) would cover all three.

- **Parry and Heated Body (SPELLS-33.T4k, T4k2):** Parry is offered without checking that the creature wields a melee weapon (a disarmed parrier still parries), and Heated Body triggers on melee hits only, not on a creature touching or grappling the Remorhaz. Both are rare; the GM can decline the reaction or apply the damage by hand.
- **Multiattack slot-contract limits (ATTACK-11.T4, D93):** Gibbering Mouther's Blinding Spittle, Glabrezu's spell and Kraken's Fling are not slot fillers, because they are not modeled as action Features. Chuul's tentacles (needs a grappled target) and Wyvern's claws (needs flying) carry no condition. Tyrannosaurus's two attacks may share a target. Hydra and Violet Fungus offer optional slots up to their maximum count, not their current heads or tendrils. The GM can skip or adjudicate these by hand; add filler kinds or conditions when real play needs them.
- **Engulf drag cost (ATTACK-7.T8):** an engulfed creature moves with the Shambling Mound through the generic hold-drag, which doubles the Mound's movement cost unless the target is two or more sizes smaller. The print sets no penalty, so a Large Mound carrying a Medium target pays double. The GM can adjust movement by hand; add a "carries without penalty" hold option if this comes up.
- **Kraken Lightning Storm repeat bolts (ATTACK-5.T1):** the print lets several bolts strike one creature. The compiler refuses repeated save targets, because a creature named twice would save twice, so each creature is named once (up to 3). Repeated save targets would need a ruling on combining saves.
- **Degraded equipment repair (SPELLS-33.T6i):** corrosion penalties are permanent, as the SRD prints, and no rule repairs them. A GM or Sheet command that clears an item's `itemDegradation` entry would cover homebrew repair.
- **Rust Monster Antennae item pick (SPELLS-33.T6i):** the Antennae corrode the target's first eligible item in a fixed order (armor, then shield, then weapon). The print lets the monster choose. A GM pick from the target's eligible items would cover this if tables want it.
- **Engulfed and unable to breathe (ATTACK-7.T8):** the Shambling Mound's Engulf applies Blinded and Restrained, but "unable to breathe" stays description text, because there is no suffocation model. It only matters for an engulfed creature that would otherwise cast verbal spells or hold its breath. The GM adjudicates by hand.
- **Table-wide roll presentation (ENCOUNTER-8.T2):** only the roller's own dice presentation shows and animates a roll mode change. Other players see the roll as a text card (`CampaignRuleCheckRoll`), with no ✕ or added-die animation. A shared roll presentation for the whole table is a new surface; if it renders history, it must animate only rolls that arrive after it mounts.
- **Retained Equipment Feature prose (PLATFORM-21.T1a, D163):** a held item's retained rules pin its own label, description, quote and material description, but not the prose of its Equipment Features. If a homebrew source is deleted, those feature descriptions no longer show; the rules still apply. Pin them if deleted sources turn out to be common.
- **A Creature reaction that spends a feature resource (SPELLS-33.T4k1):** creature reactions are offered on a hit, but one whose use spends a charge or other feature resource is skipped, because the reaction receipt carries no feature-resource spend. No SRD creature reaction needs one yet; add the spend to the receipt when one is authored.

- **Movement-contact damage (SPELLS-33.T6e4, T6e3b):** damage a creature takes from a zone it moves or is moved into (`encounterSpatialMovementPreparation`, `encounterMovementActionResponse`) does not end its "until it takes damage" effects or create damage-triggered grants; the turn-zone and melee-retaliation roots do. An until-damaged holder being moved into a damaging zone is rare, and the GM can end the effect by hand.

- **Collision saves and Legendary Resistance (SPELLS-33.T6k2b4b):** a creature that spends Legendary Resistance on both its caught save and its struck collision save in one cast (or is struck twice) shares an actor-keyed charge audit, so the second charge accounting is unproved. Rare; the GM can adjust the charges by hand.

- **Flyby outside opportunity attacks (SPELLS-33.T5k):** Flyby grants immunity to opportunity attacks only. A creature that leaves reach provokes nothing either way, so the grant is never consulted there, and other "leaves reach" triggers (none authored in the SRD) would not see it. Watch for a homebrew trigger that should respect it.
- **Deferred Death Throes area (SPELLS-33.T6e1b, D187a):** the HP-zero area (`raiseRoomHpZeroEffects`) runs once per committed command and raises nothing while the Encounter already waits on a decision. A holder defeated in the same commit that opens a Concentration save (or any other pending decision) therefore raises no area, where the target design queues it behind the pending decision in a deferred pending-snapshot field, as `deferredCleaving` does. The other defeat roots (retaliation, turn zone, legendary action, movement reaction, spatial contact) are not proved to reach the same seam. A creature with an HP-zero area dying that way is rare (the Balor is CR 19); the GM resolves its printed Death Throes by hand: each creature within 30 feet makes the Dexterity save and takes the fire damage. Build the pending-snapshot field and one proved HP-zero seam across the roots when a table hits it.
- **Chained Death Throes (SPELLS-33.T6e1):** a creature reduced to 0 hit points by another creature's HP-zero area (a Balor killed by a second Balor's explosion) does not trigger its own. Two Balors dying together is rare; the GM resolves the second explosion by hand.

- **Bound-item spells (D156, SPELLS-4.T2e):** Shillelagh recast on a new club does not end the first; a Magic Weapon handed to another creature keeps its bonus with the creature it was cast on; a fire-immune creature still gets Heat Metal's disadvantage; unattended objects can't be chosen; Shillelagh on an off-hand club is not modeled apart from the main hand; a Sheet-side unequip ends a bound grant only at the next Encounter action; a Creature can't bind a grant to an item. Each is rare, and the GM can end or adjust the effect by hand.
- **Creature bound-item casts (SPELLS-4.T2e):** a Creature acting with a bound-grant action is offered no items (Creatures have no chosen-item loadout yet), and its missing-item refusal reads UNAVAILABLE because its plan is known only after its roll. Creature casters of these spells are rare in the SRD; the GM applies the effect by hand.
- **Bonus-die spends outside saves (SPELLS-4.T2c2b):** an attack-roll die is spent without narrowing by attack domain. Contests roll no held dice and spend none, and a cast-reaction check carries no dice. All three are rare, and the GM adds the die by hand.
- **d20 floor outside ability checks (SPELLS-4.T2c3):** Glibness's `MINIMUM_ROLL` floors the d20 of Sheet and Encounter ability checks only. Contests, saving throws, attack rolls and cast-reaction checks carry no floor, and no authored spell asks for one. All are rare, and the GM raises the roll by hand.
- **Knight Leadership limit (SPELLS-33.T4c):** the die is not limited to creatures that can hear and understand the Knight. Leadership is a Bless-style grant on chosen willing creatures within 30 feet when used, ended by the Knight's incapacitation.
- **Added damage dice on other attack paths (D156, SPELLS-4.T2d):** ON_HIT bonus dice (Divine Favor, Hex, Hunter's Mark, Enlarge) are consumed and added only on the single-target attack path. Early-return branches add no dice, and Reduce's d4 penalty floors damage at 0 rather than 1. Multi-target attack actions with an active rider are uncommon, and the GM adds the die by hand.
- **Passage edge cases (SPELLS-33.T6k1):** a creature that ends its turn inside an object (Incorporeal Movement) takes no 1d10 force damage, so the GM applies it. The Tiny creature and two-sizes-apart crossings wait on Q26. The drag-route label doesn't show the passage multiplier.
- **Concentration inside a Legendary turn window (RULES-6.T1d):** a homebrew Legendary option that targets one creature and whose lasting result needs Concentration is left out of the turn window, because the window cannot start a maintained effect (no SRD Legendary option does this; area options are delegated and can). Its feature still runs as a normal action on the owner's turn. Fix if seen: let the window start, replace and drop Concentration as a normal action does.
- **A left-out Legendary option shows no reason (RULES-6.T1d):** a Legendary option the turn window cannot run (a shape its compiler does not plan, a list of chosen creatures, an area whose owner has no token, or a lasting result that needs Concentration) is absent from the window with no explanation, since the choice carries only runnable options. The GM can resolve it by hand. Fix if seen: carry an `unavailable` list with reasons on the Legendary choice, as Creature feature discovery does, and show it in the window.
- **Legendary cast pick (SPELLS-33.T3a6):** a Legendary use of a damage-or-grapple action, such as the Vampire's legendary Unarmed Strike, always runs its first authored option, because the `LEGENDARY_OPTION` command carries no pick. The default is pinned in `creatureCastChoiceDiscovery.test.ts`. The GM can grapple by hand afterwards.
- **Attack decoy roll-card line (SPELLS-4.T2k2):** when an attack targets one of Mirror Image's decoys the roll card shows the decoy's armor class as the defense but does not say a decoy took the attack. The Convex-side action-choice and target-modifier reads prepare attacks for display only, so they need no decoy.
- **Sanctuary gaps (SPELLS-4.T2k3):** A server-rolled save (a creature, or a player on auto-roll) leaves no roll card. A cast on a chosen list of creatures (`ACTORS`) is not gated, and the Sanctuary DC is read when the attack is made rather than pinned at cast. A creature that casts Sanctuary needs a spell save DC on its stat block. The pause prompt names no trigger. Only gates that use the caster's save DC are supported. The GM can rule each by hand.
- **Sanctuary new-target gaps (SPELLS-4.T2k3b):** the offered creatures are not pre-filtered by range, sight, defeat or eligibility, so an ineligible pick is refused by the ordinary warnings or errors and the offer stands. Two warded creatures can bounce an attacker between them, one offer per failed save. The offer lists creatures a player may not see by id (the pick is checked for visibility when answered). A late retry of the original command id after a retarget is rejected as reused. Only single-target (`ACTOR`) actions retarget.
- **Spell school immunity and Inscrutable (SPELLS-33.T6m1):** the thought-reading and emotion-sensing clauses beyond divination spells, and the "unless it wishes" opt-out, are not modelled. A Creature's spell actions carry no school, so they aren't gated. Insight checks have no subject, so Inscrutable's disadvantage isn't enforced and the GM applies it. A chosen list that includes an immune creature is refused instead of skipping it. The Invisible Stalker's Faultless Tracker (direction and distance to its quarry) is description-only: the GM tells the players.
- **Enthrall's "other than you" exclusion (SPELLS-4.T2k1):** Enthrall's Perception disadvantage also applies when the target tries to perceive the caster. The spell excludes the caster, but players rarely make that check against the enchanter mid-speech.
- **Per-source immunity after a save (SPELLS-33.T7b):** the immunity granted by a successful save against Dreadful Glare is not tracked per source Mummy, as the stat block words it (see the limitation recorded on the T7b branch). Two Mummies glaring at the same target in one fight is rare.

- **Sacred Weapon's light and early end (D156, SPELLS-31.T4e):** the 20-foot bright and 20-foot dim light, and ending the effect on your turn as part of another action, stay description. The Encounter has no light source or free-action end to author them against, so the GM applies both by hand.
- **Timed self actions with several outcomes (D156, SPELLS-31.T3b):** the Encounter compiler accepts one outcome per self action, so Empty Body (invisible plus resistance) and Gaze of Two Minds stay MANUAL in play, as their closed rules did. Only an 18th-level monk and one warlock invocation have them, and the GM applies them in a moment.

- **Plant Growth excluded areas (D156, SPELLS-4.T2a4):** the caster can't cut holes in the zone, so allies in an excluded patch still pay the difficult-terrain cost. The real fix is a zone shape with authored exclusions. A GM-ruling prompt would add a reminder without changing any movement.

- **Choosing when to spend a rolled die (D156, SPELLS-4.T2c):** Guidance and Resistance are used up on the holder's first matching test. The player can't save them for a later roll or decide after seeing the d20. Most Guidance casts happen right before the check they're cast for.
- **Rolled dice on initiative (D156, SPELLS-4.T2c):** Guidance doesn't apply to initiative, which is a Dexterity check. Using it there is a table trick.
- **Crowbar and Portable Ram grants are spent by any check (D217, SPELLS-4.T4b):** the free action grants a Strength check modifier until the end of the turn, but the next ability check of any ability uses it up, not only the next Strength check. A player declares the leverage right before the check it's for, so another check in between is rare.
- **Critical range on damage that is not an attack (D158, SPELLS-31.T5d):** a critical threshold and Brutal Critical's extra dice apply to attack rolls only. A save-based or automatic hit has no d20 to lower, which matches the SRD text.
- **Added damage dice outside the single-target attack (D156, SPELLS-4.T2d):** Branding Smite ends on the first hit of a single-target attack; area and multi-target attack outcomes don't consume it, and outcome branches that return early add no damage dice. Smites and marks are nearly always used on one weapon attack.
- **Reduce's damage floor (D156, SPELLS-4.T2d):** a reduced creature's damage floors at 0 (the System floor), where the SRD says 1. It only matters when a 1-damage hit rolls high on the d4.
- **Bestow Curse's wasted action (D156, SPELLS-4.T2d):** the start-of-turn save that loses the turn's action is a GM ruling. It needs a held effect's turn-start save that repeats every turn and loses that turn's action on a failure. The other curse options resolve on their own.
- **Spell-scoped damage modifiers (SPELLS-31.T5i1):**
  - An untyped spell damage bonus adds once on each damage path, so a spell with both an attack path and a save path could show it on both. No SRD spell does this.
  - Room roll-mode, critical and trait checks know only the spell's id, so a school, level or damage type condition there fails closed (the bonus is not offered). Damage bonuses, the case the SRD needs, read the full spell.
- **Active Character request on a deleted Run (D236):** a switch request stays open when the GM deletes the Run it waits on, until the GM approves or declines it or the player cancels it. Fix if seen: delete the Run's requests in the Run deletion transaction.
- **A hit that leaves a lasting effect and also calls a save (RULES-7, 2026-12-30):** "hit: damage, an effect that always lasts, and a separate save" is not run in an Encounter when the lasting effect and the save sit in one Effect (`characterHitSaveRiders.test.ts`). Splitting them across two Effects (the save as a passive Feature's rider on a weapon whose hit leaves the effect) has no test, so it is not a way to write the rule yet. Activate saves it with the notice "This will save, but the game can't run it automatically yet." naming the Effect. Moving the lasting effect into the save's failure outcomes runs, but is a different rule: the effect then depends on the save. Fix if seen: let a hit's result blocks hold a lasting effect beside the nested save.
- **An attack whose whole hit damage is rolled on a table (RULES-7, 2026-12-30):** a roll table on a hit needs the hit's own direct damage before it ("D&D roll table on a hit needs the hit’s own damage before it."), so "on a hit, roll a d6 for the damage type and deal 2d6 of it" with no fixed weapon damage is refused. Authored today as fixed damage plus a table of extra damage. Fix if seen: let the table's landed row be the hit's primary damage.
- **A hit table's lasting row beside a save the same hit calls (RULES-7, 2026-12-30):** a hit rolls its table and then calls its follow-up save, but when a row of the table lasts (a condition for 1 minute) the whole attack is refused ("D&D roll table row that lasts cannot share the hit with a follow-up save."), because one plan holds what a hit leaves. The table and the save may come from different sources (a homebrew weapon's table, the wielder's passive or optional save rider), and an optional rider counts even on hits it is not chosen for, so the attack is then missing from the encounter action drawer and is rolled by hand from the Sheet. Fix if seen: let the row's plan and the save's plan both hold on one hit.
- **A Character's refused attack is hidden without its reason (RULES-7, 2026-12-30):** when a Character's merged attack (weapon plus riders) cannot be compiled, the encounter action drawer leaves it out and drops the refusal message, while a Creature's refused action is listed disabled with the reason. The authoring notice judges each Effect alone, so a weapon and a rider that only fail together publish without a notice. Fix if seen: list the refused Character action as unavailable with its reason, and judge riders with the attacks they ride.
- **A derived save DC (8 + bonuses) outside a Character's action (RULES-7, 2026-12-30):** a repeated save or a zone's entry save against a derived DC runs only when a Character's action settles it. A Creature's or encounter Feature's action, a passive zone and an environmental zone resolve only fixed and source DCs, so they refuse it ("D&D save DC is unavailable.", "A zone that uses its user’s save DC needs it resolved."); a relationship's recurrence takes a fixed DC only. Fix if seen: resolve a derived DC for a Creature from its challenge-rating proficiency bonus (the same input as the incoming attack gate entry above).

### Enlarge/Reduce size change (D156)

Enlarge/Reduce's damage die, Strength checks and Strength saves ship in SPELLS-4.T2d. The size category change (and its reach, space and equipment) stays in the description, because effects can't change a creature's size yet.

- **Intimidating Presence extension and range end (D156, SPELLS-31.T5l):** the barbarian can't spend an action to extend the fear, and it doesn't end when the creature ends its turn beyond 60 feet or out of sight. Only a 14th-level Berserker has it, and the shipped turn of fear is the common case.
- **Chains of Carceri lockout on a carried Character (D156, SPELLS-31.T5l):** the lockout is an Encounter-scoped effect, so a Character it reaches is free of it after the Run instead of at the warlock's next long rest. A warlock meeting the same Character twice between long rests is rare.
- **After-save immunity edge forms (D156, SPELLS-31.T5l):** a creature trait whose immunity also ends the effect on that creature, and the Mummy's immunity keyed to every Mummy rather than to one source, stay description-only.

- **Will-o'-wisp light radius (D156, SPELLS-33.T6j):** the wisp always sheds its widest light (bright 20 feet, dim 20 more); it can't shrink the radius as a bonus action. A GM-run wisp shrinking its light is rare.
- **Hidden token light (SPELLS-33.T6j):** a hidden Creature's token is withheld from players, so the light it sheds is missing from their view while perception still counts it.

- **Area push picks outside the ordinary area flow (ATTACK-7.T5d, D157).** An area push that needs a destination pick fails closed when the area settles through a GM removal, through a hit-point-pool area or a chosen-creatures action with no saves, or when one creature is moved two ways by the same action. No SRD action does any of these with a choice; hold the pick on those paths if content needs it.

- **Spell grants that spend a class resource pool (D156, SPELLS-31.T3b):** a spell grant's charges are its own pool or an item's charges, so Empty Body's Astral Projection (8 ki, 18th-level monk) stays description-only. To support it, add a class-pool cost to spell grants (SOURCE_CHARGES for class resources).

- **Darkmantle engulfing a large head (D156, SPELLS-33.T3a):** the Darkmantle's Crush blinds the target it attaches to on an advantaged hit whatever its size; the SRD limits the engulfing to a Medium or smaller target. A relationship's conditional target state has no size limit; add one if a Large target comes up.
- **Mage Armor after armor comes off (D156, SPELLS-4.T2a3):** Mage Armor is suppressed while its target wears armor instead of ending, so it returns if the armor comes off within its 8 hours.
- **Mage Armor on a Creature (SPELLS-4.T2a3):** a Creature's armor class adds only fixed armor-class bonuses (`withCreatureActiveGrantArmorClass`), so Mage Armor's 13 + Dexterity formula does nothing on a Creature. Characters are the usual targets; fold formula grants into Creature facts when a table casts it on a Creature.
- **Disarm does not use up an `ON_ATTACKED` grant (SPELLS-4.T2a3):** Disarm's attack roll reads the defender's grants but consumes only the defender's `ON_ABILITY_CHECK` grants, and it has no defender batch to release a condition in, so a Guiding Bolt mark survives a Disarm attempt for the next attack. Consume it with `targetEndedEffects` once Disarm settles the defender in its own batch.
- **A Creature's sense grants in Encounter perception (SPELLS-4.T2a4):** A Creature perceives only with its stat-block Senses; a sense an Active Effect grants it (a Creature casting See Invisibility or Darkvision on itself) is not folded in, unlike a Character's. Fold Creature sense grants into `perceptionSenses` and Scene vision if a Creature caster needs it.
- **See Invisibility in darkness (D156, SPELLS-4.T2a4):** See Invisibility grants ordinary sight that perceives invisible creatures. Each of a creature's senses is checked on its own, so a caster who also has Darkvision still cannot see an Invisible creature standing in darkness: Darkvision reaches the darkness but not the invisibility, and this sense reaches the invisibility but not the darkness. Fix by combining a creature's visual senses into one check if players hit this.
- **Slow's spellcasting delay (D156, SPELLS-4.T2a5):** a slowed creature casting a 1-action spell rolls a d20 and on an 11 or higher the spell takes effect on its next turn. The delay stays description-only (a GM ruling cannot follow a saving throw). Author it as a Modifier if slowed casters come up often.
- **Slow's chosen targets (D156, SPELLS-4.T2a5):** Slow is authored as the 40-foot cube's contents; the caster's choice of up to six creatures inside it is the GM's (unaffected actors can be left out of the area cast).
- **Silent Image in Encounters (D156, SPELLS-4.T2a5):** the illusion manifest is authored but the compiler places no illusion in Encounters, so the cast stays a manual action; the Investigation check against the spell DC is the GM's.
- **True Seeing's secret doors and Ethereal sight (D156, SPELLS-4.T2a5):** truesight is granted; noticing magically hidden secret doors and seeing into the Ethereal Plane stay description-only.
- **Couatl poison duration (D156, SPELLS-4.T2a3):** the 24-hour active-effect bound now fits the Couatl's Bite poison, which still stays description-only until its duration is authored.
- **Random fling direction (D157).** The Air Elemental's Whirlwind flings a creature in a random direction; its controller picks the square instead. Add a rolled direction if GMs ask for it.

- **Triggered Character auras while the source is down (D155).** A Character-sourced passive zone with an ENTER or turn trigger would still catch while its source is unconscious, because the spatial readers do not read Character play state. No SRD Character has such a zone. Thread an unconscious-source input through the spatial readers if homebrew content needs one.

- **Aura bonus pinned at placement (D155).** An occupant save bonus such as Aura of Protection pins the source's ability modifier when the zone is placed. A mid-Run Charisma change updates it only when the token is rebound.

- **A reactor dropped by melee retaliation keeps its Concentration until the next check (SPELLS-20.T6d2b, D153, D95).** When a Fire Shield or similar zone drops an opportunity attacker to 0 hit points, the movement's D95 end pass still looks only at the mover, so the reactor's Concentration is not ended in that settlement. Needs a holder that is both shielded and the target of a concentrating reactor; fix by running the D95 end over every damaged actor of the settlement.
- **Flaky custody test (2026-12-27).** `developmentCustody.test.ts` ("executes the actual currency lifecycle...") once failed with `Unauthenticated` and passed on rerun; cause unknown.
- **`IsolateNotClean` came back (2026-12-27).** `campaign-membership-custody` failed once on an inventory page read (run 52187836605, attempt 2) and passed on rerun. QUALITY-19.T2 fixed one cause (the username word list), so look for a second function that retains module memory if it recurs.
- **Flaky lease-renewal test.** `apps/session-worker/test/nativeRoomAdmission.test.ts` ("renews the authorization lease with one read per half-lease...") once made 4 authorization reads instead of 3 (Tests 39111148417, attempt 1) and passed on rerun. Likely a timer-boundary race in the test clock. Fix if it recurs.

- **Fire Shield past 100 rounds or recast (D153):** the zone lasts the Run while its resistance expires after 100 turns, and recasting while it is up stacks a second zone; dismissing it early is not offered. A timed zone lifetime would close all three.

- **A cast-time pick on a movement reaction (SPELLS-30.T1, D148).** A Character reaction whose effect offers a CHOICE pick is still discovered as a movement reaction, then fails to prepare with a raw `CastChoiceUnavailableError` instead of being dropped as stale. No SRD reaction offers a pick; fix by skipping such sources at discovery when one does.
- **An authored pick past the option-list limits (SPELLS-30.T1, D140).** A CHOICE with more than 20 options fails the compiled-entry schema parse, which fails every action of that Character, not just that one action. Zone picks share this. No SRD spell comes near the limit; fix by making the per-candidate compile refuse it (MANUAL) when homebrew needs more.
- **A carried caster whose dependents are all outside the Run (D151).** The room loads none of those dependents, so it reinstates no Concentration, and damage in the Run stages no check for them. The caster's next Concentration still ends them. A START read of grants stamped with the Run's Characters would close it.

- **A margin rider outlives an early-ended parent (D149).** The Drow's sleep lasts "while poisoned", but curing or GM-ending the poison mid-sleep leaves the unconscious rider for the GM to end. A persisted effect-to-effect end link would close it.

- **Auras and spells that ignite flammable objects (SPELLS-20.T6, D144).** The Balor's Fire Aura and similar effects ignite unattended flammable objects; no object state is modelled, so the GM narrates it.
- **A GM private roll resent across a room epoch (QUALITY-1.T1).** The room refuses a private-roll nonce sent before the current epoch ("This roll was already made.") instead of replaying the stored roll, as chat now does. Rare (needs a reconnect across an epoch change between send and retry); fix by replaying from the room's retained-roll record.
- **Creatures that do not need to breathe (SPELLS-20.T4b3, D141).** Stinking Cloud's automatic success covers poison immunity only. No SRD 5.1 stat block states that a creature does not breathe, and the SRD undead and constructs are almost all poison-immune, so no breathing fact is modelled. Add an authored creature fact and a Character grant domain when homebrew content needs it.
- **Fleeing a source (SPELLS-29.T2):** the `CONDITION_SOURCE_FLEE` warning covers an Action other than Dash taken through `RESOLVE_ACTION` and area actions. Disarm, escapes and held-grant flows do not warn, and the rider never inspects the distance a move actually covers after the Dash.
- **Other failure-margin riders (SPELLS-27.T11, D149).** `failureMarginRider` covers a follow-up save after a hit whose rider adds a condition for the parent's duration. Still manual: a margin on a direct save (the Medusa's Petrifying Gaze, the Mummy's and Mummy Lord's Dreadful Glare), a margin that changes the parent's duration (the Homunculus bite: 1d10 minutes instead of 1) and a non-condition margin (the Ghost's aging). Extend the rider when one of these is played.
- **A failure-margin rider on an automatic save failure (SPELLS-27.T11).** The margin node compares the save total with the DC, so a save failed automatically (a paralyzed or unconscious creature's Strength or Dexterity save) probably applies the rider only when its total is also low enough (unverified). None of the three SRD riders is a Strength or Dexterity save; fix when one is.
- **Trait invisibility that also ends on using a named action (SPELLS-27.T10).** The Quasit (Scare), Will-o'-Wisp (Consume Life) and Duergar (Enlarge) invisibility also ends when the creature uses that action. No end event covers using a named action, so it ends only on an attack, a cast or Concentration; the GM undoes it by hand. Rare; fix with an action-used end event if it arises.
- **Invisible Characters in the target list (ATTACK-17.T4b, D131).** `unseenReason` reads `INVISIBLE` only for creature actors: a Character's conditions live on its Sheet and are `[]` in the player projection, so an unseen Invisible Character is marked `HIDDEN`. Rare (needs the GM to reveal an unseen Character the player does not control); fix by projecting the Sheet's Invisible fact when it arises.
- **A maintained-state owner Character that is not a Run actor has no room fixture (ROOM-6.T2, D-pending-room-6-t2).** The room test covers a GM-removed Character (D82; still a Run actor) but not a Character absent from the Run's actors: the memory store's `effects.create` requires the target actor in the Run, and the fixture lists Character dependents only through Run actors. Production loads such an owner through `maintenanceCharacterOwnersAtLoad`, the same path the GM-removed case exercises. Fix by seeding a `CHARACTER`-owned effect when the fixture gains a Character table.
- **Teleport undo after the turn ended (SPELLS-28.T1b).** The GM's scene undo restores a spent teleport allowance only on the current turn's record. Undoing a teleport move after its turn ended restores the position but leaves the allowance spent, so the cast's own undo is then refused. Rare (needs an undo across a turn boundary); fix by finding the record by the spending command's id regardless of turn.
- **Stale teleport allowance at commit (SPELLS-28.T1b).** If the cast is undone between the room planning a teleport and its commit, the commit fails with a generic error instead of `TELEPORT_UNAVAILABLE`. The rollback is correct and a retry reports the refusal.
- **Teleport sight is "explored", not line of sight (SPELLS-28.T1b).** A `VISIBLE` destination (Misty Step) must be an explored point for the mover; with fog off every point counts, and a previously explored point behind a wall still counts. Replace with a line-of-sight test when the Scene gains one.
- **Spell attacks count as casts for ON_CAST_SPELL (REACTION-4.T3h, D136).** `castsSpell` is true for a Creature spell-attack action, so ON_CAST_SPELL effects fire for it, but it is not counterable (only `spellCast` actions are offered a counter). Left unchanged by D136; revisit if a rules effect keyed to real casts misfires.
- **A spell link on a Creature capability (REACTION-4.T3h, D136).** `spellCast` carries only `castLevel`. Linking the System spell for display, with a save-time check that `castLevel` is at least that spell's level, is a nice-to-have.
- **Undoing a hit that ended a Character's form (SPELLS-28.T4c, D130).** The form ends and any carried-over damage lands on the Sheet in the same batch; a scene undo of that damage action restores the Sheet but does not put the form back. Undo the cast instead, or recast.
- **A hit-point-maximum effect applied or ended while a Character wears a form (SPELLS-28.T4c).** The effective maximum is the form's plus its effects; the form's hit points are not re-clamped when a maximum effect ends mid-form.

These are rare paths, roughly under 5% of sessions, whose failure is visible and recoverable (user direction, 2026-10-15). Fix one when real use shows it happening.

- **A Self cube smaller than a grid cell beside a token smaller than the leftover (SPELLS-23.T1):** when the cube's edge plus the caster's side is no more than one cell, no grid line gives the face a shared length with the side, and `cubeFromSideOutline` places the cube on the nearest line, touching the caster at most at a corner. No SRD Self cube is that small; the fix is to place the face flush at the side's start when no grid line qualifies.
- **A Self cube's face can miss the press on an off-grid caster (SPELLS-23.T1):** each grid-line place owns an equal share of the side, so for a caster whose side does not sit on grid lines the picked place may not contain the pressed point. Nothing reads the origin for cover; the aim is still the side and the place the caster chose.

- **Spells and features whose printed end is a GM call (SPELLS-27.T5):** Animal Friendship, Awaken, Calm Emotions, Eyebite, Mass Suggestion, Mislead, Modify Memory, Phantom Steed, Produce Flame, Project Image, Sequester, Suggestion and Oath of Devotion's Turn the Unholy are closed rules or manual adjudications that create no effect, so a harm, damage, attack or cast that ends them is applied by the GM at the table. They are listed with their covering mechanism in `packages/source-data/src/srd/endEvents.test.ts`. Authoring any of them as a real effect removes its entry there.
- **Charm Person's save advantage while fighting (SPELLS-27.T5):** the target has advantage on the saving throw if the caster or their companions are fighting it. No conditional save advantage exists on the spell's save, and it is not an end event.
- **Waking a Brass Dragon's Sleep Breath target with an action (SPELLS-19.T3):** the unconscious condition ends on damage taken, but "someone uses an action to wake it" is not a commit event; the GM ends the condition by hand.
- **A Creature attack with no ability bonus escapes an ability-scoped attack grant (SPELLS-19.T3b):** a Creature's attack ability is read from its first damage outcome's `ABILITY_BONUS`, so an attack whose stat block carries fixed damage only (no ability bonus) is never matched by Weakening Breath's Strength-scoped disadvantage. The SRD stat blocks carry 285 such bonuses, so it shows only on a hand-authored Creature; the fix is an explicit attack ability on the Creature attack.
- **A projectile aimed again at a creature whose form its earlier dart ended (SPELLS-28.T2, D130):** the dice settle each entry against the hit points the earlier entry left, which are the form's, so the commit finds the actor back at its origin's hit points and refuses the second dart as stale. The caster re-aims; the fix is a settle that follows the revert (carry-over included).
- **Undo of a damage action that auto-reverted a creature form (SPELLS-28.T2, D130):** the revert restores the form's hit points, which `restoreHitPoints` refuses once the actor is out of its form. The GM corrects the hit points by hand; a form-aware undo can follow if it shows up in play.
- **"You must have seen the creature" for Shapechange and Wild Shape (SPELLS-28.T4, D130):** the filtered form choice checks creature type, challenge-rating cap and excluded speeds against the System's creature list, but not whether the caster has met that creature. The table polices it; a per-Character known-forms list can follow if it shows up in play.
- **Willing Polymorph targets still roll the save (SPELLS-28.T4, D130):** a willing creature can fail on purpose, and the GM can override the roll. A "willing target skips the save" choice needs a willing-target input on the command.
- **The creature picker is not narrowed by the filter (SPELLS-28.T4, D130):** the Action drawer lists the System's creatures; the Worker refuses one the filter rejects at cast. Narrowing the list by type and challenge-rating cap is a presentation change.
- **Failed-counter binding is by reactor id only (REACTION-4.T3c):** persistence binds a failed Counterspell spend to the held pause by the reactor's id, without comparing the pin, the sealed choice or the d20. Similarly, the reactor-is-target merge doesn't compare the failed receipt's Character version. Both inputs come from the room's own planner, so a mismatch needs a room bug, and the GM can undo the action.

- **A free GM pick for an attack on a square (ATTACK-17.T4):** the GM chooses only among the creatures whose token covers the square. Letting the GM name any creature (a creature that dodged into the square, a large creature the token footprint misses) is a larger rule and is deferred.
- **Square attack answer after the pending index is lost (ATTACK-17.T4a):** a retried GM answer replays by its derived child command id; if the room journal has forgotten the pending and the occurrence index, the retry is rejected as stale rather than replayed. Rare and recoverable by aiming again.
- **A cast that ends the caster's Concentration while the same command damages that Concentration (SPELLS-27.T3b):** the concentration plan reads the stored slot before the cast's ended effects are deleted, so a Concentration-held Invisibility caster who casts Shield (or sits in its own damaging area) and is still hit in the same command fails the commit with a concentration-child error; the GM resolves it by hand. Fix by planning concentration against the slot as the cast leaves it, or by binding damage before the effects end.
- **Square attack range is checked on the GM answer (ATTACK-17.T4a):** the aim seals the candidates, and the ordinary attack run on the named creature raises its normal range warning then, so the player learns of an out-of-range target only after the GM answers.
- **Frightened's sight gate outside attacks and Disarm (SPELLS-29.T1):** reactions (opportunity attacks, cast reactions), legendary actions and movement-passage contests prepare without `loadSourcesSeen`, so a sourced Frightened keeps its disadvantage there even when its source is out of sight. Rare (a frightened creature reacting or contesting while its source is hidden); the GM can set the roll mode. Fix by passing the loader at those preparation sites.
- **A condition held both sourced and unsourced counts as unsourced (SPELLS-29.T1):** when two effects own one Frightened and one recorded no source (a hand-applied or immediate untimed frighten), the condition reads as unsourced and stays always on. Rare and conservative.
- **The "Its Source" toggle shows on relationship conditions (SPELLS-29.T1):** the authoring map shows `recordsSource` on every condition outcome, including actor-relationship conditions, where it has no effect.
- **Frightened sight reads the Scene once per source (SPELLS-29.T1):** `readNativeLiveSourcesSeen` reads the holder's perception Scene for each recorded source, beside the attack's own read. One source (the usual Fear or dragon) is one extra Scene read for an attack by or at a sourced Frightened creature; a creature frightened by several sources pays one per source. Fix by reading the Scene once per holder.
- **A Frightened source bound to another Scene (SPELLS-29.T1):** if a recorded source's token is bound on a Scene other than the holder's, the perception capture refuses as stale and the attack fails instead of treating the source as unseen. Not known to be reachable (an Encounter's tokens share one Scene); the GM recovers by removing the condition.
- **A repeat attempt gate with roll influence on one save (SPELLS-29.T1a):** the schema refuses `repeatAttemptGate` beside `repeatRollInfluence`, since the two would share one pinned perception requirement. No SRD save needs both. Fix by pinning each its own requirement fact.
- **Repeated saves made at once on application ignore their perception options (SPELLS-29.T1a):** the schema refuses a `repeatAttemptGate` on such a save, and `repeatingImmediateFollowUpSavePlan` compiles without a `repeatRollInfluence`, which it drops. No SRD immediate repeated save authors either. Fix by carrying both through that plan's turn-end recurrence as the direct plan does, then lift the schema refusal.
- **A refused repeat attempt's graph still reports a save result (SPELLS-29.T1a):** the gated graph disables only its d20, so the save-test node runs on the settled minimum and its outputs read as a failed save; interpretation and the turn-result schema treat it as refused. Nothing reads those outputs today. Fix by feeding the allowed fact into the save-test operation so it emits no result when refused.
- **A failed counter keeps its reactor's cast-ended effects (SPELLS-27.T3b):** a Counterspell that fails its check is still a cast, but only a successful counter ends the reactor's own cast-ended effects (for example Invisibility). Since QUALITY-9.T1b2 and T1c3, a counter is a reaction child, and a failed check is that child's gated commit; the inline failed-counter receipt and `planNativeFailedCounters` are deleted. If seen, end the cast-ended effects at the gated child's own commit, as any cast does.
- **A Scene edit while a square attack pends (ATTACK-17.T4a):** the candidates are sealed with the Scene version; a token moved afterwards does not change them, and the child attack re-reads the Scene as any attack does.
- **An empty square is refused until T4b (ATTACK-17.T4a):** a player who aims at a square with nobody on it gets `TARGET_UNAVAILABLE`, which tells them it is empty. T4b replaces it with the guaranteed-miss root.
- **A second Action Surge in one turn (ATTACK-9.T3):** SRD Action Surge is once per turn, but the feature-action path has no per-turn use cap, so a level-17 Fighter with two uses can spend both in one turn. The second one sets the same action count and wastes a charge; the GM can undo it. The fix is a per-turn use cap on feature actions, authored in data for Action Surge.
- **Live-backend script spawn failure:** if `yarn` can't start, `scripts/liveBackendValidation.mjs` throws an unhandled rejection instead of a step error. This is dev tooling; the run still fails, just with a noisier log.
- **`--fresh` guard:** `liveBackendValidation.mjs --fresh` checks the container by name only. A different container given the same name would be reset.
- **A creature named twice by a projectile list that leaves a condition (SPELLS-19.T1):** `advanceAreaPrepared` does not add the effect an earlier entry created to the creature's `activeEffects`, so a repeated-target action whose outcome applies a condition reads the condition as already present when it records the second entry's baseline. No SRD projectile action applies a condition; it needs an authored list action that does.
- **Concentration area over the per-actor dependent cap (SPELLS-19.T2):** one maintained state holds an effect per failed creature, and `MAX_MAINTAINED_RULE_EFFECT_DEPENDENTS_PER_ACTOR` (64) caps them. An area that fails more than 64 creatures at once (a Scene of 65+ tokens inside one sphere) fails the commit with a generic store error instead of a domain rejection.
- **Concentration area where every creature saves (SPELLS-19.T2):** no effect is created, so the caster's earlier Concentration is not replaced. This mirrors the single-target path, where a made save also leaves the earlier Concentration running.
- **Concentration cast on a creature named twice (SPELLS-19.T2):** the chosen-creatures variant shares the area maintenance path but has no test that names one creature twice under a Concentration outcome.
- **Chosen-creature list and a moved Scene (SPELLS-8.T12):** the list commit (`areaCommitPersistence.ts`, `input.area === null`) does not re-read the Scene, so a token moved between planning and commit (the sphere membership or range was checked at plan time) is not re-checked. Single-target commits re-read it. Only a Scene edit landing inside one command's await gap triggers it, and the GM can undo the cast.
- **Range outline of a shaped chosen-creature list (SPELLS-8.T12):** Mass Cure Wounds draws no range outline from the caster (`enforcedRange` reports UNLIMITED for the creatures; the picked point carries the 60 ft range), yet the room warns for a point beyond it.
- **Replay of a completed chosen-creature cast:** `actionAdmission.ts`'s replay branch expects a mechanics-batch output, so a retried command id after the room journal has forgotten it may raise "Stored Encounter action receipt mismatch." Unverified; point-area roots may share it.
- **Pool-paid attack reactions (SPELLS-8.T8):** an attack reaction cast from a limited-use or fixed-level pool (for example Shield granted once per rest) is not offered, because the reaction receipt carries no pool spend (`nativeEncounterAttackReaction.ts`). The cast is still available from slots and as a normal action; offering it needs the reaction receipt to spend and restore the pool use.
- **Sight-gated saves (ATTACK-10.T4):** Danger Sense is not lost while Deafened (no holder-state predicate for it), a sight-gated save contributor gives nothing to the save inside an attack's rider, and a flagged grant scoped to a Condition or Rule applies to base saves only. A point area's GM reason names the caster, not the origin, and lists no Sense. Each needs a rarer authoring shape than the SRD uses.
- **Rage on outright death:** a grant that ends only on a condition (SRD Rage ends on Unconscious) is not ended when its holder is `DEFEATED`, for example a raging Character killed outright by massive damage. The grant stays visible on a defeated holder, and the GM can end it (`encounterGrantLifetimes.ts`).
- **Pact Magic slot level for upcasting:** when the only slot a Character has is a higher Pact Magic slot, the cast keeps the spell's own level. So a Cleric/Warlock casting Cure Wounds from a 2nd-level Pact slot rolls 1d8, not 2d8. The player can choose the higher-level cast candidate instead.
- **Creature type warning for a Character target (SPELLS-8.T13):** a Character's facts carry no creature type, so Hold Person on a player Character never raises `TARGET_CREATURE_TYPE_EXCLUDED` even though a Character's race implies a type (Humanoid in the SRD). The GM sees no warning, and the spell works, which matches the SRD for Humanoid Characters.
- **Telepathic Bond gaps (SPELLS-28.T3):** the web shows no bond badge, because the client has no active-effect projection for any effect kind (a new read-side projection, not bond-specific). A Character target's Intelligence is unreadable (facts carry none), so the Intelligence warning is raised for Creatures only. A bonded creature that leaves the Encounter keeps the member id in its peers' frozen bond. Bonds change no rule; each is provenance until the duration ends.
- **Sneak Attack on Feature-sourced attacks and movement undo (ATTACK-9.T2d):** a Character on-hit rider merges only onto equipment-sourced attacks, so a Feature-sourced attack (a Bite Feature) gets no Sneak Attack. A movement opportunity attack has no GM undo, so its spent once-per-turn use is only released when the turn ends.
- **Once-per-turn limits outside the general attack path (ATTACK-9.T2d):** Legendary Actions, Disarm, the target's own reaction, area rules and the read path supply no turn-use loader, so a homebrew attack authored `ONCE_PER_TURN` there is refused as unsupported (fails closed). The immediate follow-up save branch applies neither restrictions nor the usage limit. More than 16 distinct once-per-turn keys spent by one actor in one turn would fail the row parse. Two commits racing on one key hit the version fence first; the persistence backstop throws a plain error.
- **Projectile at a creature already at 0 hit points (SPELLS-26):** a second dart of Magic Missile at a creature an earlier dart dropped still resolves against the chained hit points and is reported with the rest; the room does not warn or redirect it. Rare, visible and recoverable by undo.
- **Duplicated digest prose:** the README restates the image digest that `.github/workflows/live-backend.yml` pins, so the two can drift when the digest is bumped.
- **A reaction that only adds a follow-up is refused after being offered (REACTION-4.T2):** `resolveNativeActionReaction` requires a used reaction to change the attack's bound facts or the reactor's defenses. A Tiefling casting Absorb Elements against fire already resists it, so the use throws a plain error after the offer; the player can decline and the pause stays. Rare, recoverable. The fix is to scope the must-change check to `ATTACKED_SELF` and refuse at discovery.
- **Grant- or rider-added damage types are not seen by reaction discovery (REACTION-4.T2):** `attackHitDamageTypeIds` reads only the attack's authored outcomes, so a damage type added by an active grant or rider does not offer an Absorb Elements named for it. (The crit-only over-offer is fixed in REACTION-4.T3.)
- **Absorb Elements' resistance lasts as long as its melee bonus (REACTION-4.T3):** both ride one effect that ends at the end of the caster's next turn, while the SRD ends the resistance at the start of it. Splitting them needs a reaction to create more than one effect.
- **Absorb Elements' follow-up is spent by any attack roll (REACTION-4.T3):** the grant is consumed on `ON_ATTACK_ROLL`, which the Worker consumes before the hit is known, so a miss or a non-melee attack roll also spends the melee bonus. Rare (the next attack is usually the melee attack) and visible on the Sheet; the fix is a hit-only, melee-only consume event.
- **Half damage on a successful save is unproved for a Character cast (SPELLS-8.T2):** the room Fireball proof answers every save with a failure. The halving path is shared with Creature area actions, which prove it. If it broke, a Wolf would visibly take full damage and the GM could correct its HP.
- **The GM sees the believed roll mode while targeting (ATTACK-17.2):** the target hover readout reads the acting Character's believed mode for every viewer, including the GM, who knows the true mode. It is the safe mode for a shared screen; a GM-only "true mode" line is the enhancement. Rare to matter and the roll card still shows the real result.
- **Undo can re-add a concealment observer (ATTACK-10.T1):** `restoreConcealmentPrune` restores the observers a move pruned without a version fence. A move prunes A, the GM re-adds A, A's Search removes A, and then undoing the move re-adds A. The GM sees it and can edit the observers.
- **No concealment prune under MANUAL automation (ATTACK-10.T1):** movement has no targets in MANUAL mode, so a hider that steps into view keeps its observer list. Attack sight on a Scene ignores the list anyway; only Search is affected, and the GM can edit it.
- **The concealment prune checks only the final position (ATTACK-10.T1):** a hider that crosses an observer's open line mid-path and ends behind cover stays hidden. Arguably a GM call.
- **`generated-parity` can miss a dirty generated file outside the checksum list (PLATFORM-13.T10):** the stage compares each listed file's checksum and the `git status --porcelain` of the generated roots against their own baseline. A file under `_generated` that is already untracked or modified when the run starts, and is not in `generatedFiles`, shows the same status line after codegen even if codegen rewrote it. Today every tracked `_generated` file is listed, so it needs a new codegen output plus a dirty tree. CI starts from a clean checkout, where `generatedDrift.mjs` is exact.
- **Fireball's room proof uses a stand-in wizard (SPELLS-8.T2):** the fixture is a level-1 Fighter with Wizard spellcasting and a hand-written slot table. A real Wizard Class whose slot table lacked the 3rd-level row would visibly not offer Fireball.
- **Repeated short terms split by punctuation are partly unmasked (ACCOUNTS-7.T2):** in Standard campaign text, `ASS. Ass! (ass)` masks only the first `ass`. The matcher skips punctuation, so the next short whole-word term fails its word boundary. The text stays visible and the GM can switch the Campaign to Mature or edit it.
- **Removing a canonical subject from the corpus (PLATFORM-18.T1):** the seed fails before any write, naming the removed ids (`assertNoRemovedSubjects` in `seed.ts`), so a removal still needs a reset. Real removal can reuse `deletion.ts`: `removeCatalogueMetadata`, `reconcileAuthoredDeletionDependencies` and `deleteOwnedActiveAuthoredContent`. The mismatch is visible and loud.
- **Allies are offered Counterspell (REACTION-4.T3b-2):** every Character in range with the spell is offered it for a cast, including the caster's allies, as the rules allow. A per-player preference to auto-decline allies' casts is not built.
- **Each cast loads the other Characters (REACTION-4.T3b-2):** discovering Counterspell reads every other Character in the room per cast. Cheap for a table; revisit if a room's Character count grows.
- **A reactor with no token on the Scene is not offered Counterspell (REACTION-4.T3b-2):** range cannot be read, so the offer fails closed.
- **A countered concentration spell and one-roll grants (REACTION-4.T3b-2):** a countered cast starts and ends no Concentration and consumes none of the caster's one-roll grants.
- **Eight offered reactions cap a cast (REACTION-4.T3b-2):** each eligible slot level is a separate option and a cast pause holds at most eight, so a reactor with slots 3 to 9 plus a second `SPELL_CAST` reaction makes the pause fail to build and the cast cannot be made. Needs a level 17 or higher Character with two such reactions.
- **A user-authored `SPELL_CAST` reaction that rolls or cancels conditionally is offered, then refused on use (REACTION-4.T3b-2):** discovery checks only that a cancel outcome exists. Declining still works. T3c's authored check removes the roll case.
- **The drawer names no cast for a nested counter offer (REACTION-4.T3d):** a holder offered a counter to a Counterspell sees the same menu as for the original cast; which cast it answers is not shown.
- **Canonical definitions, Systems, sources and catalogues are still insert-or-identical (PLATFORM-18.T1):** only authored subjects are replaced in place. Changing a reusable definition, System, content source or catalogue record in the corpus fails the seed with `Canonical content conflict`. The fix is to extend the in-place replace to those records.
- **Homebrew pins of a replaced canonical definition (PLATFORM-18.T2):** a canonical reusable definition is replaced in place and keeps `version` 1, with its checksum as the revision identity. A homebrew document that pinned the old checksum is not re-checked when the seed replaces it, so it keeps resolving the new definition. It surfaces only when a corpus change rewrites a definition that homebrew content already references, which is rare and visible in the definition's own page. The fix is a dependents check on definition replace, like the one subjects run (ADR 0024).
- **A replaced variant or subrace cannot move to a parent that is not yet imported (PLATFORM-18.T1):** the replace resolves the new parent first, so a seed that re-parents a subject to a brand-new parent fails with the missing-parent error. Rerunning the seed after the parent is imported resolves it; the manifest order does not guarantee parents first for a re-parent.
- **`damageTypeIds` accepts duplicates (REACTION-4.T2):** authoring the same damage type twice in a `DAMAGE_TAKEN` trigger is accepted and harmless; a uniqueness check on the schema would reject it.
- **A resistance-only reaction seals no change in its audit (REACTION-4.T2):** `adjustment.defenseBefore === defenseAfter` and the bound-facts checksum are unchanged, so replay does not cross-check the defenses the reaction added. Sealing the defenses checksum in the adjustment would make the audit self-evident.
- **Other `.public`-keyed player reads still ignore an unseen creature (ATTACK-17.T2):** the player projection, turn, targets and result recipients follow `playerSeesActor`, but `pendingReads.ts`, `rollReveals.ts`, `rollModeReasons.ts`, `ruleRollCards.ts`, `turnResponseAuthority.ts`, `cleavingResponseAdmission.ts` and `actionAreaPending.ts` test `actor.public` alone. A player could read a roll or prompt that names an unseen creature the GM has not revealed. It needs a hidden creature caught in a live prompt.
- **Summary feed pushes only on fog changes (ATTACK-17.T2):** a player's Campaign summary re-reads the visible-creature list when the Encounter changes, not on every fog change, so a creature stepping out of sight can stay in the count until the next Encounter update.
- **Room Scene id mismatch fails closed (ATTACK-17.T2):** if the room's composed Scene is not the Encounter's bound Scene, the player lists no bound creature until the room catches up, as the Convex reads do.
- **On-hit riders from equipment-granted Features (ATTACK-9.T2a):** `collectOnHitRiders` reads class, subclass, race and feat Features. A passive Feature granted by an item or a nested option of an item is not collected, so a magic item's "extra 1d6 on every weapon hit" does not ride on the hit. Collect from the equipped items' Features when real use needs one.
- **A rider takes the weapon's first on-hit damage type (ATTACK-9.T2a):** a weapon that deals two `ON_HIT` types (a flaming sword) gives a "weapon's damage type" rider the type of its first `ON_HIT` entry by path order, not the primary type ("first authored", not "primary"). Rare; the author can name the type instead.
- **On-hit riders reach equipment weapon attacks only (ATTACK-9.T2a):** `appendActions` merges riders into the root-equipment attacks. An unarmed strike or a Feature-granted attack (a spell attack, a natural weapon) takes none, so a rider whose trigger is `UNARMED_ATTACK` never applies. Pass the riders to those sources when an authored rider needs them.
- **A passive CHOICE path's ON_HIT damage is collected as a rider (ATTACK-9.T2a):** `isOnHitDamage` accepts every `DIRECT` entry, which includes the options of a `CHOICE` path, so a passive Effect with a choice of `ON_HIT` damage merges all options. Only the weapon-type flag is restricted to fixed paths (schema). Restrict collection to `FIXED` paths if such an Effect is authored.
- **An Effect whose every restricted group is gated off has no OUTCOME graph (ATTACK-9.T2b):** template enumeration cannot know the attack's roll mode, so it seals the authored groups; if specialization then filters all of a path's groups away, `resolveEncounterActionPhaseExecution` throws "A selected outcome path requires its sealed OUTCOME graph." A rider merges into a weapon's unrestricted damage, so this needs a standalone restricted-only attack Effect. Treat a null specialization of an enumerated template as "nothing owed" if one is authored.
- **Path restrictions evaluate the attacking item's checks only (ATTACK-9.T2b):** `reduceEffectRestrictions` answers item identity, category, property and sole-weapon checks; anything else (a Character or class fact, `ATTACK_ABILITY`, another subject) fails its group whatever its constraint. Route those through the Grant-level `restrictions` or extend the reducer when a path needs them.
- **Path restrictions are honored on the general attack TEST_OUTCOME branch and equipment attacks only (ATTACK-9.T2b):** the schema limits them to `ON_HIT`/`ON_CRIT` paths, but the immediate and repeating follow-up-save branches, SINGLE_GRAPH actions, active-effect-plan outcomes (APPLY_GRANT, ACTOR_RELATIONSHIP), roll-table repeats and manifest behavior paths ignore them, and spell-cast, Encounter feature and creature actions never run `reduceEffectRestrictions` (a weapon check there throws at OUTCOME). Reject or honor them when such an Effect is authored.
- **The Sheet and mechanic DTOs show a gated rider as unconditional (ATTACK-9.T2b):** `normalizeCharacterActionMechanicFacts` emits the restricted DAMAGE row with no conditional marker, so the dice roll target lists Sneak Attack dice on every finesse attack. Add a conditional marker to the mechanic row when the Sheet needs to tell them apart.
- **`ATTACK_ROLL_MODE` is offered on every Equipment facet (ATTACK-9.T2b):** it is meaningful only in path restrictions; on a grant or modifier restriction it normalizes to `UNSUPPORTED` and fails closed. Scope the predicate to path restrictions when the facet model can express it.
- **Opportunity attacks and reactions measure no enemy proximity (ATTACK-9.T2c):** only `prepareAttack` passes `loadEnemyProximity`, so a gated rider (Sneak Attack's nearby enemy) is withheld from a movement-reaction or Disarm attack even beside an enemy. Pass the supplier at those call sites when a reaction attack should earn the rider.
- **A gated attack's Scene capture is all-or-nothing (ATTACK-9.T2c):** `ACTION_AREA_SCENE` reads every bound actor's token, so an unavailable or stale token binding (a GM removing a bound token mid-Encounter) refuses the whole attack, not just the rider, as it does for an area action. Scope the capture to the target's and consulted tokens, or clean bindings on token removal.
- **A NEUTRAL target never has enemies (ATTACK-9.T2c):** `encounterActorRelationship` is never HOSTILE when either side is NEUTRAL, so attacking a NEUTRAL creature never earns an `ENEMY_NEAR_TARGET` rider; "an enemy of the target" is not expressible in the disposition model.
- **`ENEMY_NEAR_TARGET` is offered on every Equipment facet (ATTACK-9.T2c):** it is meaningful only in path restrictions; elsewhere it normalizes to `UNSUPPORTED` and never applies.
- **An unmeasured Scene fails an `ENEMY_NEAR_TARGET` check with no way to acknowledge it (ATTACK-9.T2c):** an attack that names no Scene (a Table without positions) never earns the rider. A GM-acknowledgeable "Scene unmeasured" warning, as for an unchecked reach (D11), would let the table apply it by hand.
- **A follow-up-save weapon plus an appended rider is rejected (ATTACK-9.T2a/T2b):** `mergeOnHitRiders` appends riders last and `immediateFollowUpSaveEntries` requires the save entry last, so a weapon with an on-hit save and Sneak Attack does not compile as a follow-up save. Order riders before the save when such a weapon exists.
- **No settled roll card for a sight-adjusted movement reaction or Disarm (ATTACK-10.T3):** an opportunity attack or Disarm whose attack d20 settled in a different mode than the roller entered posts no `D20_MODE_ADJUSTED` card, and Disarm does not store `modeAdjustment`. Movement reactions and Disarm contests post no roll card at all today; the held die and the GM caption still show at the prompt.
- **A spatial move that catches many prompted creatures can exceed the 256-command cap (SPELLS-20.T1):** each prompted candidate now appends one d20 command plus one per damage die to `resolutionCommands` (capped at `MAX_SPATIAL_CANDIDATES` in the pending root and the receipt metadata), so about 256 / (1 + dice) prompted candidates in one move fails the parse mid-occurrence. Derive the bound from candidates × (1 + max dice) or refuse at plan time if a real table reaches it.
- **A placed zone whose source actor left the Encounter leaves its damage-dice prompt unanswerable (SPELLS-20.T1, unverified):** `decisionActorIds` reads the source actor to find the roller; a removed source probably throws, leaving the pending entry for a GM revert. Verify and fall back to the target's controller or the GM.
- **A carried effect does not resume for a Character that joins an ACTIVE Run (SPELLS-5.T10, D151):** only a PREPARED Run's START resumes carried effects, so a Character added mid-fight keeps its Campaign-minute expiry until the Run completes or the clock reaches it. Resume on the actor-add command when a table hits it.
- **A carried effect held only through a worn form does not resume (SPELLS-5.T10):** `persistCarriedEffectResumes` lists each Character actor's own effects; one carried on a worn form keeps its expiry. Rare, and the clock still ends it.
- **Removing a reinstated caster from the Run leaves the Concentration standing (SPELLS-5.T12, D151):** an actor removal ends no maintained state, so the relinked grants keep their link until the Run completes, when they detach and carry over again. An action-made Concentration behaves the same today.
- **Undo cannot restore a relinked carried grant (SPELLS-5.T12):** an effect restore derives `sourceEncounterId` from the definition's origin, which names the earlier Run, so restoring a relinked grant would fail its read check. Rare: it needs an undo of a command that ended one relinked grant alone.
- **A reinstated Concentration emptied by its own dependents does not record the caster (SPELLS-5.T12):** when the last relinked grant expires or is consumed, `TERMINATE_WHEN_EMPTY` deletes the state without appending the caster to `concentrationCasterCharacterIds`, so stamped grants on Characters outside the Run stay until the caster's next Concentration or the clock ends them.
- **Crusher's move is not optional (ATTACK-7.T5):** the homebrew Crusher fixture moves its target on every qualifying hit, because an on-hit rider's only player choice is a paid one (`optionalOnHit: SPELL_SLOT`, D123). Candidate: a free optional rider kind, so "you can move it" spends the once-per-turn use only when chosen.

- **Heroism's last temporary hit points leave at once (SPELLS-4.T2t, D156):** a recurring effect's final tick and its expiry fall on the same turn boundary, so the temporary hit points of the tenth start-of-turn tick are released in the same execution. The spell ends a moment later in the rules, so the gap is cosmetic.
- **A form's temporary hit points carry no source (SPELLS-4.T2t):** entering or leaving a form drops the pool's effect source, so an effect that gave temporary hit points before the change cannot take them back when it ends. Rare: it needs a temporary-hit-point effect held across a form change.

### Code-quality refactors (deferred from Phase 8.2, 2026-10-17)

The user cut these from pre-alpha scope for time to market (D145 amendment). They came from the five-surface code-quality audit; QUALITY-1 (diverging duplicates) and QUALITY-3.T1a (lint in CI) shipped. Re-register as PBIs when picked up.

- **QUALITY-2 Each rule has one implementation.** Temporary-HP-first damage and temporary HP non-stacking, Polymorph carry-over, action source-spend settlement, the Character campaign context, currency group validation, the random number source, System-dispatched armor class and the mechanics receipt validation each have one implementation called from every site, with existing tests green and no assertion weakened. Planned work: Consolidate each listed rule into its owning package and delete the copies. Includes Convex endCarriedConcentration, a local copy of the shared endChosenConcentration (found by QUALITY-1.T1).
- **QUALITY-4 Contracts and primitives come from one place.** Checksum, integer, boolean and uniqueness schema primitives, the Scene command input unions, the mutable Scene table list, account and import-preview validators, and web-local types come from packages/schema; the campaign DTO carries a canManage flag replacing the 12 owner-and-active checks; token control and formatting helpers have one shared home per package. Planned work: Move each duplicated contract and primitive into packages/schema or a domain-named shared module and update every caller.
- **QUALITY-5 Pre-launch shims and dead code are gone.** Legacy optional fields are migrated in development data and made required or deleted, old schemaVersion branches are normalized at load, completed one-off migrations are deleted, dead exports, re-export chains and compatibility aliases are removed, frontend names drop the word runtime, and the 19 legacy authored URL redirect routes are removed. Planned work: Migrate development data, tighten the schemas and delete each shim, migration, alias, dead export and legacy redirect route.
- **QUALITY-6 The live room is split along its seams.** Every room command goes through one journaled-command path; nativeLiveSessionRoom is a thin router over admission, command pipeline, per-scope executors, transient relay and Scene cache modules; the single-target and area encounter planners are split into phases; the web holds one live-session WebSocket per campaign. Planned work: Extract runJournaledCommand, split the room and planners by responsibility, and share one live-session connection per campaign on the web.
- **QUALITY-7 Monolithic modules are split by responsibility.** effectActionCompiler, sheetCommandReducer, path.ts, facet.ts and nodeDefinition.ts are split by responsibility, with the duplicated node maps built by one factory and their casts removed; the authoring form context becomes a narrow read context with explicit props; CampaignVttStage, the VTT Scene renderer and the form renderer factories are split into plain modules and components; guided authoring forms are typed by their schema DTOs (RELIABILITY-8.6 left one shared narrowing point, `isGuidedValues` in `apps/web/src/forms/guided/guidedValues.ts`, because AuthoringLayout, FormRenderer and the four Resolved*.factory renderers are `withForm` components over one object-typed form shared with the Character Builder; making them generic over the domain values is about 35-50 files, orchestrator ruling 2026-10-25). Planned work: Split each listed module along its responsibilities and remove the casts and single-use factories that the splits expose.
- **QUALITY-8 Each game System has one policy bundle.** Generic encounter and character modules resolve System behaviour through one per-System policy bundle instead of direct dnd5e imports, one-entry maps and separate registries; compiled graph node roles are exported constants or graph tags rather than repeated string ids. Planned work: Introduce the per-System policy bundle, migrate every lookup to it and replace string node ids.
- **Retire the public personal Sheet read (RELIABILITY-21.T33).** The web reads only `characters.sheetSlices.get`; `characters.sheet.get` derives the whole Sheet and serves tests and proofs only. Planned work: move it to an internal test helper and repoint about 30 convex-test files (about 230 call sites) and the remaining sequential proof reads.
- **Split the Sheet slice read contract (D214).** `characters.sheetSlices.get` serves stored sections and, when they are stale, derives the whole Sheet in the same query, so every call loads the derivation's module graph (about 2.97 MB, about 65 ms per call on the self-hosted backend) even when it serves stored rows. A stored-only read bundles to about 1.95 MB. Planned work: split it into a stored-section query and a separate fallback query the web calls only when the stored read reports stale, and lower the `sheetReadModuleBoundary` ceiling for the stored read. Revisit if PERF-2 shows Sheet reads near the 1 s limit on staging.
- **QUALITY-3.T1b (lint).** knip in CI for dead exports, files and dependencies, configured per workspace (entry points: routes, Convex functions, Worker entry, stories, tests); its current findings deleted (deleting unused code is pre-approved) or listed as public package entry points.
- **QUALITY-3.T1c1 (lint).** Package boundary rule (D145): survey each web import of rules-runtime (38), source-data (38), authoring (6) and design-system (5) and each Convex and Worker package import, propose the allowed matrix in the workbook for an orchestrator ruling, then enforce it in lint with the crossing imports fixed.
- **QUALITY-3.T1c2 (lint).** Root-barrel ban: codemod the 1,072 root @artificer-toolkit/schema and @artificer-toolkit/shared imports in non-test code to their narrow subpaths, then make the root barrel import a lint error.
- **Web unit tests share workers (PLATFORM-13.T15, 2026-10-18).** With `isolate: false`, the web vitest step took 232 s against 340–553 s isolated. But 42 of 297 files failed because `vi.mock` and module state leak between files: no Convex client, vi.fn called 0 times, duplicate role=alert, missing QueryClient. Planned work: give every web test its own mock and provider setup and teardown, then flip the web unit project to `isolate: false` once three full runs are clean (run 39173494325 lists the failing files).
- **QUALITY-3.T1d (lint). Superseded by RULES-2.T1 (2026-10-20, ADR 0039):** the guard landed as a shrink-only per-file size budget (`scripts/sourceRatchets.mjs`, [CI validation](../architecture/ci-validation.md#lint)); splitting the budgeted files is separate work. Original entry: large-file flag (D145): a non-test file over 1,500 lines fails lint unless it is in a reviewed allowlist. Each of the 18 current files gets a responsibility review: split at a real seam, or stays allowlisted with a one-line reason. The allowlist may only shrink.

### Damage mirror source reactions and movement undo (D184)

Damage a Warding Bond mirrors to its source applies hit points and defeat only. The source's damage reactions (a concentration check, effects that end on damage) do not run for it, and a voluntary move's undo transitions omit the mirror's change. Running the source's reactions needs the post-settlement step to raise the same follow-ups a root's damage does; the undo gap needs the mirror batch recorded in `commandCharacterTransitions`. Undo of a root whose damage was mirrored is refused until both exist.

### Pit Fiend Fear Aura as a passive zone (D147)

The Fear Aura is authored as a start-of-turn save aura (the closed rule is deleted). Matching the full SRD rule needs four generic zone options: a placement filter by disposition relative to the source, a zone condition that ends at the start of the target's next turn, per-zone, per-target immunity for the rest of the Encounter after a made save, and suppression while the source is incapacitated (generalizing the defeated rule).

### SRD effects with no engine support yet (RULES-3 coverage check, 2026-12-29)

These 19 SRD effects save and show their text, but the GM runs them. Activate says so for homebrew built the same way.

- Falling: Slow Fall, Feather Fall.
- Creating an ally or an animated object: Animate Dead, Simulacrum, Chain Devil Animate Chains.
- Outcomes on objects: Climber's Kit, Manacles, Secret Chest.
- An aura whose made save grants 24-hour immunity: Hezrou Stench, Pit Fiend Fear Aura, Sea Hag Horrific Appearance.
- Darkness attached to its source: Darkmantle Darkness Aura.
- Illusory duplicates: Cloaker Phantasms.
- Teleport at a movement cost: Dryad Tree Stride.
- Temporary hit points with a duration: False Life.
- A freely arranged area of several cubes: Fire Storm.
- A lasting plant portal: Transport via Plants.
- A coating that later fire ignites: Oil (flask).
- A wall or zone placed by a creature's action: Ice Devil Wall of Ice. Only Character actions reach zone placement.

The Net's limit of one attack per turn is also unenforced for a wielder with Extra Attack.

### Margin-of-failure riders on direct saves (D149)

The failure-margin rider is wired only on follow-up saves. Direct-save actions that author one (Medusa, Mummy and Ghost gazes, Homunculus) fail closed at compile until the direct save path learns the same margin node.

### Grapple on an opportunity attack (SPELLS-33 T3a6)

An opportunity attack cannot prompt for a cast choice, so a damage-or-grapple attack (Vampire Spawn Claws, Vampire Unarmed Strike) takes its first authored option, damage. Letting the attacker pick grapple would need a pick on the reaction prompt.

### Release a grapple to draw (D152)

Drawing a weapon while every hand holds a weapon or a grappled creature is refused today, so the grappler releases first. D107's prompt to release a grapple as part of the draw would save that step.

### Touch and Heated Body retaliation (D153)

The Balor's "touches the balor" clause needs a touch event, which the rules runtime does not model. Heated Body is authored as a zone-less passive melee trait (SPELLS-33 T4k2, Remorhaz); Azer and Salamander still carry it as description only and can author the same trait.

### Hand-rolled retaliation dice (D153)

Melee-hit retaliation dice are system-rolled even when the zone source rolls by hand. Offering the hand roll would pause the attack for the defender, as turn zones pause today.

### Zones that block vision (D154)

A zone with `BLOCKS_SIGHT` (Wall of Fire, Wall of Thorns) is projected, but Scene vision and line of sight read only Scene barriers. Feed sight-blocking zones into the vision and line-of-sight checks.

### Conditions in the GM turn order (RELEASE-8.T2 walk, 2026-11-07)

The GM sees a combatant's conditions only in the token hover tooltip (`vttTokenPresentation.model.ts`). The turn-order drawer (`CampaignTabletopEncounterDrawer.tsx`) lists grants and concentration but no conditions, so a paralyzed Goblin looks normal there. Show each combatant's active conditions as compact chips in the turn-order rows, from the same presentation model the tooltip uses.

### Undo for contested actions (D105)

Undo refuses every CONTESTED_ACTION root: Grapple, Shove, Disarm and the contested escape. A generic contest revert would restore the spent attack, the applied conditions, the forced movement and the grapple hold, the same way for every contest.

### Disarm defender picks its check (D152)

Disarm seals the defender's check from the initiator's selection. The optional rule lets the target choose Athletics or Acrobatics. Seal both checks and let the `CONTEST_CHECK` resolution pick, as Grapple does.

### Wind Wall blocks projectiles and gases (D154)

Wind Wall's appear save ships in SPELLS-4.T1g. Its deflection of small projectiles, its block on gases and fog, and its ranged-attack interaction are not modeled yet.

### Web obscures and burns (D156)

Web's restraint, escape and difficult terrain ship in SPELLS-4 and SPELLS-20.T4d. Its light obscurement and its burning (a 10-ft cube burns away in a round, dealing 2d4 fire to a creature that starts its turn in the fire) are not modeled yet.

### Day-scale durations on the Campaign clock (D156)

Partly built by D222 (QUALITY-15.T3i to T3i3): a compiled effect longer than the 24-hour turn bound, up to weeks, now expires on the Campaign clock. Month and year durations are still refused, and Awaken's 30-day charm still ships as a GM ruling until it is authored onto that expiration.

### Regenerate regrows limbs (D156)

Regenerate's immediate heal and its 1 hit point each turn ship in SPELLS-4.T2t. Regrowing severed body parts after 2 minutes stays in the description, because no limb model exists.

### Pact of the Blade leftovers (SPELLS-31.T4v, 2026-10-29)

Pact of the Blade binds a melee weapon the Warlock already holds; conjuring a new weapon in a chosen form, the weapon vanishing 1 minute after it is more than 5 feet away, and the 1-hour ritual that bonds a magic weapon stay in the description. The bound proficiency and magical trait apply in the live room only, because the Sheet does not fold active-effect grants into its values (it also shows Shillelagh's base die). Folding every active grant into the Sheet's evaluation, the same fold the room uses (`withCharacterActiveGrants`), would fix both and change many Sheet values (Shield of Faith, Bless), so it is its own work item.

### Standing effects that never return or arm on obtain (SPELLS-31.2, 2026-10-25)

SPELLS-31.2's standing effects come back only after a long rest or short rest, and a rest is what first turns them on, which fits Tranquility. Two cases need an arming step when the feature is gained, which crosses the Builder/Sheet seam (about size 2): a "never returns" cadence, and a standing effect expected before the first rest. More end conditions ("fails a save", "is hit") join the existing End On list when a feature needs them.

### Hitting cover (ATTACK-14, deferred 2026-10-26)

The 2014 DMG variant where a ranged attack that misses only because of cover hits the cover instead, and a creature providing the cover takes the hit when the roll exceeds its AC. The user deferred it until after launch to see whether players want it. If they do, the user expects the mechanic to centre on registering a creature as cover from the attacker's line of sight to the target, rather than only retargeting a hit. The ATTACK-14.T1 seam audit found that the cover result drops which creature or wall provided the cover (`encounterCover.ts`). It also found that nothing can replay a d20 against a second target, apply its damage in the same action and undo it, so a full redirect is about Cleaving-sized. The HITTING_COVER optional rule document stays hidden from Campaign settings until a resolver exists.

### Surprise (D156)

Encounters have no surprise step, so Foresight's "can't be surprised", Assassinate's automatic critical against a surprised creature and Surprise Attack's extra 2d6 ship as description only (SPELLS-4.T2a2, SPELLS-33.T6d3b, D165). A surprise round, with creatures that can't be surprised exempt, would let it resolve.

### Shared table screen extras (SCENE-5, 2026-10-19)

- **Prompts that follow a member to any app page**: a global prompt modal on every signed-in page while a Session is ACTIVE, answered once for every tab and device, plus a "your turn" notice.
- **Presence**: a member counts as online while any non-VTT app page is open, shown on the party list and turn tracker.
- **A tabletop prompt fallback** when a member has no other app window open.
- **Chat moved out of the tabletop**, so a shared TV shows no messages.
- **OS notifications** (Notification API) for a waiting prompt when the phone is locked or the app is in the background.
- **A vision-off map-board mode** for a table that runs physical minis on a TV and wants the whole explored map shown.
- **Touch gestures beyond tap and drag** (pinch zoom, two-finger pan).

### Shared live cursors (Q19)

This is a per-person, opt-in "Share my cursor" setting, sent at most 4 times a second and only while the mouse moves. It costs about 2,000–4,000 Durable Object requests per 4-hour session with 6 people. Revisit it when revenue supports the paid Workers plan; the launch matches Roll20, with a ping only.

### Images on notebook entries (D87)

D87 removes Campaign Files, which was the only way to attach an image to a notebook section or session. Notes are text-only at launch.

- **Example:** an NPC portrait on a People section, or a sketch on a Places section.
- **Candidate direction:** one optional image field on the notebook section itself, using the existing media pipeline. It is visible to whoever can see that section, so it needs no separate file list or permission model.

Raised by the user on 2026-10-03.

### Rules-engine-native modifier model

Much of the modifier vocabulary predates the rules engine and expresses capability rules as numeric workarounds. For example, Shocking Grasp's "can't take reactions" is authored as `REACTION_COUNT` `SET_VALUE` 0. Review the whole modifier model with the engine in mind:

- capability modifiers (`DISABLE` / `ENABLE` over reactions, bonus actions, movement modes, concentration, and so on) instead of zeroing counts, so effects compose cleanly and the UI can say "Reactions disabled (Shocking Grasp)";
- which kinds should become engine rules instead of authored numbers;
- migrating SRD and homebrew content, with authoring UX that reads like the rules text.

Raised by the user on 2026-09-25 during Phase 8.2.

### Node-map DSL child-scope references

Condition paths resolve one field from the current scope or an enclosing one (`ShallowPath`), never from a child group. So the Equipment effect `grip` field is always visible, although its correct condition is the effect's own `invocation.triggerCode`. Candidate: a bounded, typed child-scope reference. See `docs/architecture/authoring-schema.md`.

### Publish-time recompute of stored Character maximum HP

A Character's stored maximum HP (display only; rules are live) updates on the Character's next write after a content republish. A background recompute of the affected Characters after publish would remove that lag.

### Fog-off Scenes skip unused fog layers

A fog-off Scene that keeps its fog layers still uses full hydration, and players download layers they don't use. Skip or defer them while fog is off.

### World time tints the Scene

The Campaign clock knows dawn and dusk, but Scenes look the same at noon and midnight. Foundry lets world time drive Scene darkness. Candidate: a per-Scene opt-in that maps clock time to a lighting tone (day, dusk/dawn, night), applied client-side from the clock the page already reads, so it adds no room or Convex traffic. Raised by the user on 2026-10-01 during Phase 8.2.

### Manual-mode rules cues

Manual mode ([ADR 0034](../adr/0034-player-control-rules-assistance-and-roll-prompts.md)) resolves no rules, so a table running the rules itself gets no hint when a rules moment passes. Candidate: an opt-in Campaign setting (it replaces the removed "Subtle reminders" `manualReminderMode`, which only gated an undisplayed receipt marker) under which the actor's controller, the GM for monsters, sees a quiet note wherever Assisted mode would prompt. Nothing is rolled, chosen or applied.

- **Examples:** "Goblin left Thorin's reach: opportunity attack?"; a start- or end-of-turn effect such as an ongoing save or damage; a Concentration check after damage.
- **Needs:** an amendment to ADR 0034's Manual bullet; detection reuses the Assisted discovery paths (Manual movement skips reaction discovery today); cues are never shown to players who don't control the actor.

Raised by the user on 2026-10-07 during Phase 8.2; post-beta.

### Merchant interface

Players add bought items to their inventory by hand and subtract the coin themselves; there are no merchants. Candidate: a GM-run merchant (a stock list priced from the System's equipment, with optional markups) where a player buys an item and the app adds it to inventory and deducts the coins in one step. A merchant line is just the item, a quantity and a price (Arrow, quantity 20, 1 gp), so items need no sale unit. Raised by the user on 2026-10-08 during Phase 8.2 (Q21); post-launch.

### Hands for spellcasting and War Caster

D107 tracks what each hand holds, but spellcasting ignores it: a caster with a sword and shield can still cast a spell with somatic or material components. Candidate: an optional enforcement that requires a free hand (or a focus in hand) for those components, with War Caster lifting the somatic requirement. Optional because many tables house-rule it. Raised by the user on 2026-10-10 during ATTACK-7 design; post-launch.

### Mounted combat

There is no rider or mount state, so a rule such as "two-handed unless mounted" can't be checked. Example: the Lance is authored two-handed, and its one-handed use while mounted is description-only (user ruling, 2026-11-10, SPELLS-4.T4b). Candidate direction: rider state on the Encounter (who is mounted on what), with grip and other mounted rules keyed on it. Post-launch.

### One free object interaction per turn

Weapon swaps and stowing are free and unlimited (D107, `encounterWieldConflict`). Candidate: track the SRD's one free object interaction per turn, so a second draw or stow costs the Use an Object action. Raised 2026-10-10 during ATTACK-7 design; post-launch.

### Turn-boundary effect order chosen by the creature

SPELLS-20.T4b2b resolves a turn boundary's effects in a fixed, deterministic order: the actor's own start- or end-of-turn effects first, then the zones it is in (such as Spirit Guardians), each batch by effect id. The SRD lets the creature whose turn it is choose the order of simultaneous effects. Candidate: an order prompt for that creature when more than one effect is due. Raised 2026-10-17 during SPELLS-20.T4b2 design; post-launch.

### Death save outcome on the tabletop

A death save rolled in play shows its outcome only on the Character Sheet (CharacterSheetDeathSaves); the tabletop shows the prompt, then the decision settles, with no tally, token mark or log entry for the player or the GM. Candidate: a success/failure tally on the dying creature's token or in the play log. Raised 2026-10-17 by the ATTACK-2.T2 journey; post-launch.

### Level-gated check on an effect (Dispel Magic)

REACTION-4.T3c authors the level-gated check as `higherLevelCheck` on a `SPELL_CAST` reaction binding (roll only when the triggering level exceeds the level the reaction is cast at; DC = base DC + the triggering level). Dispel Magic is not a reaction: it ends an effect of a given level on a target, and an effect above the slot owes the same check. Its gate needs the same shape authored on the effect side, with the check resolved by the same rules-runtime requirement, before Dispel Magic can reuse it. Raised by Phase 8 on 2026-10-16; post-launch.

### Object forms, permanent True Polymorph and Shapechange re-forming (SPELLS-28.T4, D130)

D130 swaps a creature for a creature. Candidates, each its own rule: True Polymorph turning a creature into an object and an object into a creature; True Polymorph's permanence after an hour of Concentration (the form outlasting the effect); and Shapechange's action to take a different form during the duration. Until then the GM adjudicates these by hand. Raised by the architect on 2026-10-16 while ruling on SPELLS-28.T4; post-launch.

### Metric Campaigns

Rules data is imperial: authored lengths use inches, feet, yards or miles, and the D&D System measures in feet. An unused Imperial/Metric measurement-system vocabulary was deleted on 2026-10-13 (the user's call: wire one when feedback warrants it). Candidate attach point: the System declares its measurement system (D&D 5e: Imperial), and the Campaign display setting converts from it. Only a Scene's grid can be calibrated in meters, converted at the exact 0.3048 m per foot. Candidate: a Campaign setting that shows every length in meters at presentation, using the tabletop convention of 1.5 m per 5 ft (30 ft reads 9 m), so authored content is not rewritten. It needs one decision: Scene meter grids switch to the same 0.3 m per foot, so a metric table measures exactly as an imperial one. Raised by the user on 2026-10-13; post-launch.

### Hex grids

Scenes are square or gridless, and a square is the System's base square (5 ft in D&D 5e). Candidate: a hex grid kind, with hex distance counting for range, reach, movement and areas, using the same base-square length per hex. Raised by the user on 2026-10-13; post-launch.

### Hazard and trap tools

MOVE-3 ships the small version: the GM places zones through the zone node map, types spot and disarm DCs, and reveals or disarms by hand. Candidates:

- a trap library of presets dropped onto a Scene;
- a Scene sidebar listing every zone, highlighting each on the map on hover;
- picking a roll card's result as the spot DC instead of typing it;
- a GM trigger that fires a zone on a chosen creature, for a botched disarm;
- the 2024 caltrops and ball bearings rule (first entry per turn, Speed 0, no half-speed bypass), as a System option.

Raised by the user on 2026-10-14 during the hazards and traps design; post-launch.

### Incremental rules evaluation

Track which derived values depend on which Character inputs, so a Sheet command re-evaluates only the rules whose inputs changed instead of deriving the whole Sheet. The engine was about 12 of ~72 ms per local derivation when measured (RELIABILITY-21.T16, 2026-10-29), so this pays off once parsing and hashing costs are gone (RELIABILITY-21.T25) and Characters grow larger. Post-launch; raised by the user on 2026-10-29.

### Conditional Creature senses

A Creature sense that its stat block limits to a condition or a form (a Grimlock's blindsight while deafened, a Wererat's darkvision in rat form only) should apply only while that holds, for Scene vision and for combat. Today the qualifier is display text. This is a feature of its own: a structured, system-neutral activation on the sense, resolution against the actor's live conditions and form in Scene vision, Creature authoring for the activation, and live actor form state (Shapechanger and Change Shape are GM rulings with no live form today; see "Creature forms beyond Wild Shape" below). Moved out of Phase 8 as VTT_UI-6 by the user on 2026-10-29.

### Effects that end with their source

Vampire Charm (D176) ships with its damage-triggered repeat save and its 24-hour duration. The remaining SRD clauses are description-only. Candidates:

- an end trigger for when the source is destroyed or on another plane;
- a source action that ends the effect;
- a target filter for "a creature of a type that can see the source".

Found by SPELLS-33.T6e2 on 2026-10-22; post-launch.

### Time of death and soul state

Revival spells (D177) leave their eligibility to the GM: time since death, death by old age, and a willing or free soul. Resurrection's caster cost after a year of death is description-only too. Candidate: store the time and cause of death on the Character or Creature, check eligibility as an overridable warning, and apply the caster cost from it. Found by SPELLS-4.T2g on 2026-10-22; post-launch.

### Return placement and plane rules

Removed-from-play effects (D178) return a creature to the space it left. Candidates:

- a nearest-unoccupied-space helper with Etherealness's shunt damage (2 force damage per foot);
- Blink's return to a chosen space within 10 feet;
- a plane model for the Ethereal Plane's perception and "only affects creatures on that plane", and a non-native creature that Banishment sends home for good;
- Imprisonment's immunity to later casts after a successful save.

Found by SPELLS-4.T2h on 2026-10-22; post-launch.

### QUALITY-15 zone and summon edges (2026-11-17)

- **Hunting Trap (QUALITY-15.T3aa3):** a failed escape check deals no 1 piercing damage; another creature within reach cannot free the trapped creature; the chain length is modeled as Grappled (speed 0, cannot leave its square), and LIMIT_DISTANCE_FROM_ANCHOR has no runtime. Fix if seen: an escape on-failure outcome, rescuer actors for CONDITION_ESCAPE, a distance-limit runtime.
- **Zone moves (QUALITY-15.T3y8):** a zone move has no distance fence on a gridless Scene, and a zone's sceneId is not checked against the binding Scene. Fix if seen: a gridless distance measure and a sceneId check in the MOVE_ZONE plan.
- **Summon forms (QUALITY-15.T3x2):** a summon form carries speeds but not its own defenses or senses. Fix if seen: form defenses and senses on the summon stat block.
- **Zone light before ignition (QUALITY-15.T3v4):** a zone that requires ignition and authors light would shed it before it is lit; no SRD zone authors both today. Fix if seen: gate the zone light on its ignited state.
- **Resilient Sphere (QUALITY-15.T3y6a):** attacks and effects through the barrier, the enclosed creature rolling the sphere at half speed, others moving the globe, the sphere sweeping into other creatures as its token moves, and Disintegrate ending it stay GM rulings; walks across its boundary are refused since QUALITY-15.T3y6b (D227).
- **Movement-blocking zones (QUALITY-15.T3y6b, D227):** a `CREATURE_MOVEMENT` zone refuses only a walk, fly or other non-teleport route across its boundary. Still GM rulings: a GM-dragged token, a forced push ray (`traceSquareGridForcedMovementRay`), the client route preview (the walker sees only the server refusal), attacks, spells and line of sight through the barrier, Forcecage's Charisma save to teleport out (teleport is never blocked), ethereal travel, the cage pushing out partly enclosed creatures at cast, and the bars-or-box choice. Fix if seen: the shared `spatialPathBlockingEffect` check in the drag and push paths and the route preview, a save gate on teleport out of an enclosing blocking zone, and a cover or line-of-effect rule for blocking zones.
- **Zone light drawing (QUALITY-15.T3v4b):** the web Scene draws a zone's light as plain bright and dim bands, with no colour tint (token lights carry one), and unobstructed by barriers where the rules measure barriers from the zone's nearest point; the Scene description does not mention it. A zone anchored to a token is not in `placedZones`, so its light is neither drawn nor read for token visibility on the web (holder light and the room read it). Fix if seen: a single-path tint, barrier-aware reach from the nearest point, token-anchored zones in the stage read.
- **Prismatic Wall whole-zone destruction (QUALITY-15.T3v7):** the manifest's own `destructionCriteria` (rod of cancellation) is accepted but not evaluated or shown to the GM; the GM removes each layer record with `DISARM_ZONE`. Fix if seen: a zone-wide criteria list on the layer records' `placement.destruction` and one command that removes every record of the zone.
- **A moved zone meeting a creature (QUALITY-15.T3y8c, Flaming Sphere):** in the SRD text, moving the sphere into a creature makes that creature save against the sphere's damage, and the move stops there. Today `MOVE_ZONE` re-centers the zone without settling any contact, so the sphere goes all the way and the creature makes no save. The fix is the existing moved-source contact path, not a parallel one; it was measured at well over size 3. Seams:
  - `packages/shared/src/domains/vtt/spatial.ts:1499-1516`: generalize the `sourceMoved` branch of `collectSpatialMovementCandidates` from "the source token moved" to "the zone moved". It needs a moving-zone input with its own path; `relativeSourcePath` handles only TOKEN_LOCAL geometry, while placed zones are SCENE_ABSOLUTE. Today the function returns nothing without a moving actor-bound token (line 1480).
  - `packages/schema/src/shared/spatialFacts.ts:72`: the persisted candidate's `sourceMoved` flag. The pending context's `root` (`SpatialMovementRuleRoot`, `packages/rules-runtime/src/encounterSpatialMovementRuleService.ts:82-101`) requires a `tokenId` and `movementKind`, so a zone mover is a persisted-contract change.
  - `packages/rules-runtime/src/encounterSpatialMovementRuleService.ts:404-414` and `packages/rules-runtime/src/encounterSpatialMovementPreparation.ts:124`: the settlement batch and its terminal step move a token. A zone move needs a terminal that re-centers the zone instead, plus a stop at the first contact.
  - `packages/rules-runtime/src/systems/dnd5e/eventVocabulary.ts:17-24` and `packages/rules-runtime/src/encounterZoneContacts.ts:16-25`: the ZONE_MOVEMENT event carries only ENTER, EXIT or CROSS. Add one interaction kind for "the zone moved into this creature" and pass the candidate's `sourceMoved` into the event. Flaming Sphere's save component authors it beside END_TURN_IN_SPACE.
  - The zone-move option "stops at the first creature it moves into" goes on `zoneMoveDtoSchema` (`packages/schema/src/effects/effectOffer.ts`), `ManifestZoneMoveAuthored` and `manifestZoneMove.ts`.
  - The Worker MOVE_ZONE plan (`apps/session-worker/src/nativeMoveZoneAction.ts:69-88`), its persistence (`packages/encounter-persistence/src/moveZonePersistence.ts:93-103`) and its undo (`packages/encounter-persistence/src/zoneRevert.ts:103`) move onto that settlement. The save is rolled like every other zone contact.
- **Zone move pick (QUALITY-15.T3y8b):** the drawer's destination pick marks only the zone's new center, not the footprint at the destination, and the Move button sends the picked point without a client range check (the room refuses a move past the authored distance). Fix if seen: draw the zone footprint at the picked point and warn when it is beyond the move range before sending. The "Zone moved." confirmation does not survive: the move reloads the action choices, which unmounts the section, so the row's new spent-action warning is the only sign. Fix if seen: hold the outcome in the drawer, as the section is remounted.
- **Dancing Lights (QUALITY-15.T3x3):** the cast places the lights as one combined Medium form (a 5-foot zone shedding dim light 10 feet, moved 60 feet for a Bonus Action). Up to four separate lights from one cast, each within 20 feet of another, moved together, and a light winking out past the spell's range, are not modeled; the GM places extra Scene lights. Fix if seen: a ZONE manifest placement count with a maximum spacing, a cast target carrying several points (today one `point`, `packages/schema/src/api/encounterRuleCommands.ts:176`), sibling zone records sharing the cast's maintenance, and `MOVE_ZONE` translating the group by one delta under each record's version fence (`packages/encounter-persistence/src/moveZonePersistence.ts:94`).

## Deferred rules pieces (D187a, 2026-10-23)

These rare riders ship as description with a GM ruling. Each item names the engine piece that would automate it.

- **Description-only class and creature features (D198 rubric, 2026-10-28; automate after release):** each one ships as a GM ruling.

  | Feature             | What the GM does now                               | What would automate it                                               |
  | ------------------- | -------------------------------------------------- | -------------------------------------------------------------------- |
  | Peerless Skill      | Spends Bardic Inspiration and adds the die by hand | Feature-option discovery and charge payment in the D168 check window |
  | Dark One's Own Luck | Spends the use and adds a d10 by hand              | Same as Peerless Skill                                               |

| Guards and Wards (D224) | Rules where the warded area lies and applies its effects | A freehand area shape the caster draws |
| Planar Ally (D225) | Picks and places the creature, then runs the bargain | A creature-type filter on summons and a negotiated-control state |
| Survivor | Heals 5 + Con at the start of the holder's turn while bloodied | A start-of-turn passive heal gated on HP at or below half |
| Quivering Palm | Spends ki, then applies 10d10 or sets HP to 0 | A ki-paid delayed save-or-drop outcome |
| Retaliation | Has the holder make a reaction attack and applies its damage | A reaction attack triggered by damage taken |
| Overchannel | Applies maximum damage, then the escalating self-damage | Maximized damage dice and a per-rest escalation counter |
| Heroes' Feast HP-maximum rider | Raises the HP maximum and heals by hand | A shared roll applied to HP maximum and healing |
| Animate Trees and Children of the Night | Adds the creatures with REINFORCE | A creature-summon outcome |
| Voice of the Chain Master | Nothing; the effect is narrative | Not needed |

- **Total application cap on an action:** Oil Flask's "Ignite the coating" is authored with `maxApplicationsTotal: 1` (`oil-flask.ts:102`), but no runtime reads the field. The engine piece counts an action's applications across its effect's life and refuses one past the cap. Deferred by the user on 2026-10-28.
- **Long-rest step-down and a flat d20 modifier fold:** Raise Dead's -4 penalty (D185).
- **Fresh-target per-turn repeat:** Eyebite retargeting (D186 FRESH); also tag-based ending of enchantments (Break Enchantment).
- **Compelled turns:** Confusion, Compulsion and Eyebite Panicked.
- **EXTRA_TURN:** Time Stop (extra consecutive turns and ending conditions; initiative insertion is not built) and Thief's Reflexes.
- **Gated DAMAGE outcome at start of turn on holder illumination:** the Vampire's Sunlight Hypersensitivity 20 radiant damage (SPELLS-33.T6d1, D189). Needs a gated DAMAGE outcome, lifting the heal-only start-of-turn passive limit, and a holder-light gate fact.
- **Active-effect end condition on holder illumination:** the Cloaker Phantasms duplicates vanishing in bright light (SPELLS-33.T6d1, D189).
- **Holder-action save escape:** Irresistible Dance (SPELLS-4.T2m1d). The movement, attack-roll, Dexterity-save and attacks-against grants are data; the holder's action Wisdom save to end the spell and the charm immunity ship as a GM ruling. The engine piece is a save variant of `lifecycle.escape` (an authored `escape.savingThrow` against the spell save DC, a stored `CONDITION_ESCAPE` roll kind on a non-zone effect, save facts in `prepareEncounterEscapeCheck`, `escapeEffectVerification`, `nativeEscapeAction` and offers); the cast DC pin already exists through `castFactKeys`.
- **Target-chosen save ability:** the Bulette Deadly Leap lets each creature pick Strength or Dexterity for its save (SPELLS-33.T6k3). It ships as a Strength save with the choice, the 15-foot jump precondition and the push as a GM ruling.
- **Save-result reroll window (D168 extended to every save settlement site):** Indomitable, Diamond Soul and Halfling Lucky (SPELLS-31.T5c, SPELLS-32.T5). Their charge spend is automated; the reroll of a failed save ships as a GM ruling. Lucky has no charge and also rerolls a 1 on an attack roll or ability check, so it needs the window at attack and check settlement too. The engine piece opens a post-roll reroll offer at each save settlement site, as D168 does for checks.
- **Condition suppression:** Calm Emotions.
- **Catching and throwing a deflected missile:** Deflect Missiles (SPELLS-31.T5b) automates the reduction; catching a missile reduced to 0 and the 1-ki ranged attack with it ship as description. The engine piece is a follow-up attack offer, paid from a pool, after a reaction whose reduction leaves no damage.
- **Zone cover as a cover source:** Blade Barrier's three-quarters cover (SPELLS-30.T2). The zone projects the cover, but `resolveEncounterCover` reads only Scene barriers, doors, tokens and the GM override, so the GM applies it with the cover override. The engine piece is a zone cover source in that resolver.
- **Slot-paid on-hit rider on creature attacks:** Divine Eminence (SPELLS-33.T5afp). It ships as a GM ruling. The Divine Smite optional on-hit SPELL_SLOT spend runs only for Characters, and ACTION invocations cannot spend a slot. The engine piece runs that on-hit spend for Creatures through the creature `spellCastConsumption` owner (SPELLS-33.T3c2b).
- **Falling damage:** the engine deals no falling damage, so Slow Fall (SPELLS-31.T5b) ships as a reaction GM ruling. The engine piece is a falling DAMAGE source (needs elevation, see Jumping and elevation) that Slow Fall's reduction could then answer as an INCOMING_DAMAGE REDUCE. Feather Fall and Slow Fall stay refused as reactions until a fall event exists: the engine raises no falling moment, and registering a trigger nothing raises would hide the refusal (QUALITY-15.T3p; the user chose deferral to verticality, 2026-11-16).
- **Long clocks beyond 24 hours, healing denial and rest-benefit denial:** Contagion, Mummy Rot, Death Dog disease, curses, lycanthropy, Couatl and Horned Devil wounds, and absorb-to-heal traits. Contagion (SPELLS-4.T2m3) ships its whole disease as a GM ruling on hit: the 7-day duration is over `MAX_ACTIVE_EFFECT_TURNS`, so neither its threshold saves nor its disease rows can ride an active effect.
- **Lingering creature riders (SPELLS-33.T6m2, D187a):** the saves, conditions and turn-anchored stun are data; these ship as GM rulings:
  - **Creature-tag and can-hear area filters:** the Vrock Stunning Screech sparing demons (a creature tag, not a type) and creatures that can't hear it, and the Androsphinx Roar's hearing gate.
  - **Ordinal use variants:** the Androsphinx Roar's first, second and third roar chosen by the uses spent since the last long rest.
  - **Wake action:** the Couatl Bite's poison, ended for the unconscious target by another creature's action with no check.
  - **Stacking recurring damage ended by healing:** the Horned Devil infernal wound, growing by 3d6 with each tail hit and closed by magical healing.
  - **Follow-up check under a save path:** the Horned Devil Tail's authored DC 12 Wisdom (Medicine) stanch check (`FOLLOW_UP_CHECK`) has no executor inside a failed save's outcomes, so the Tail stays on the creature attack allowlist (`OUTCOME_KIND`) until it does.
  - **Dryad Tree Stride stays a GM-handled step (QUALITY-15.T3y7b):** automating it needs a standing per-turn use limit and a movement-cost charge for a creature's own action. An uncharged free teleport would be unlimited and cost no movement, and a player can control a Dryad (Conjure Woodland Beings). Seams: `standingGrantedActions` (`packages/rules-runtime/src/encounterGrantedActions.ts:61`) reads only `grantedActions`; repeat offers exist only on held effects (`packages/encounter-persistence/src/actionChoiceReads.ts:770`); `selfTeleport` (`packages/rules-runtime/src/systems/dnd5e/effectActionCompiler.ts:1659`) accepts only a single VISIBLE or SPECIFIED_POINT teleport.
  - **Trees on the Scene for tree travel:** the Scene has no tree objects, so the Tree Stride spell's 500-foot step (a free, once-per-round repeat that teleports its caster) leaves the tree kind, a living tree at least the traveler's size (the Dryad's Large or bigger), the 5-foot entry and exit movement cost and ending the turn outside a tree to the GM.
- **Damage-taken lifecycle condition:** a held effect's `onTriggers` `DAMAGE_TAKEN` applying a timed condition, such as Contagion's Slimy Doom stun until the end of the holder's next turn (SPELLS-4.T2m3).
- **Curse tag ending:** Remove Curse.
- **Dispel acting on a placed zone.**
- **Maze escape as a spell-held effect.**
- **Holy Aura blinding attackers who hit the holder:** retaliation for multi-target holders.
- **Jumping and elevation (3D movement):** the engine has no vertical position, so Jump, Levitate and Reverse Gravity ship as GM rulings (SPELLS-4.T2o, D187a), and Second-Story Work and Step of the Wind wait on it. The speed-equal-to-another-speed value source shipped in SPELLS-4.T2o.
  - **Verticality, well after launch (user direction, 2026-10-26):** prove the 2D system in live play first. Direction, to be split into features later:
    - **Rules model ("2.5D"):** an elevation number on each token and a ground height on each grid cell. No meshes or prefab buildings.
    - **What it unlocks:** flying, falling damage, Jump, Levitate, Spider Climb, high ground, and cover and line of sight over terrain.
    - **Spatial rules that gain a dimension:** distance, reach, range, climbing movement cost, and area shapes (sphere versus cylinder, cones aimed up or down).
    - **Authoring:** a height brush painted over the existing 2D map image (raise, lower, flatten, fill a region). Every cell is ground level by default, so flat maps cost nothing extra.
    - **Top-down view (stays the default):** a height tint or contour lines on cells and an elevation badge on tokens.
    - **Tilted view (optional, Final Fantasy Tactics style):** the same data with cells extruded to their height and textured from the map image, and flying tokens shown with a ground shadow. It is a view only, so it needs no new data. It needs a 3D renderer, and phones and weak machines keep the top-down view.
    - **Limits:** a height grid cannot represent overhangs, bridges or upper floors. Those need levels per Scene (one map per floor). Build levels only if tables ask for them. Foundry core has only a token elevation number, and levels need its Levels add-on.
    - **Main cost:** the spatial engine, not the rendering.
- **Damage MULTIPLY:** Ray of Enfeeblement (SPELLS-4.T2p ships it as a GM ruling with the end-of-turn Constitution save).
- **Forced push along a line and doubled movement cost:** Gust of Wind and Telekinesis ship as GM rulings (SPELLS-4.T2p).
- **Re-aimable line and creature-type save disadvantage:** Sunbeam's fresh line each turn and the undead and ooze disadvantage (SPELLS-4.T2p).
- **Save-for-half damage beside a timed save condition on the Character compile:** `timedConditionPlan` refuses a fail path that pairs damage with a timed condition when the success path also deals damage, so Sunbeam and Sunburst stayed refused at Character compile (SPELLS-4.T2p). Done in RULES-5.T1: the plan now holds one lasting block beside damage on either result.
- **Nonmagical non-attack damage resistance:** qualified defenses apply only to attack damage, so Gaseous Form's resistance does not cover falls or traps; the GM applies it (SPELLS-4.T2p).
- **Form filters beyond type and challenge rating (SPELLS-4.T2s, D191):** an excluded creature type (Shapechange's undead and constructs) and a maximum size (Animal Shapes' Large); both ship as GM rulings.
- **Per-target forms and re-forming (SPELLS-4.T2s, D191):** Animal Shapes' different form per target and its action to re-form, as a per-target form map and a re-form offer.
- **Project Image illusory double:** a summoned token the caster sees and speaks through (SPELLS-4.T2s ships it as a GM ruling).
- **Armed or staged zones:** a glyph armed by an authored trigger (Glyph of Warding, Symbol), a bead that grows at the end of each of the caster's turns and detonates when the spell ends or when touched (Delayed Blast Fireball), and a storm that runs a different effect each round (Storm of Vengeance). All four ship as GM rulings (SPELLS-4.T2q); Delayed Blast Fireball's bead is also placed as an inert zone held by Concentration (QUALITY-15.T3y4).
- **END_OF_SOURCE_TURN zone interaction:** zones trigger only at the start of the source's turn, so Earthquake's prone save at the end of each turn the caster concentrates is description-only beside its automated difficult-terrain zone (SPELLS-4.T2q).
- **Sight-range point areas:** an area save must have a fixed distance, Self or Unlimited range, so Storm of Vengeance's cloud centered on a point the caster can see cannot be aimed (SPELLS-4.T2q).
- **Concentration-maintenance opt-out:** every held effect of a Concentration spell ends with its Concentration, so an effect that should outlast it cannot be automated. This blocks Earthquake's prone on its cast save, which lasts until the creature stands and is description-only, and Storm of Vengeance's 5-minute deafness (SPELLS-4.T2q). A GM ruling on a placed zone's appear-save failure is not supported either.
- **Indefinite non-Concentration lifetimes:** Feeblemind.
- **Zone and aura miscellany (SPELLS-4.T2r):** Guardian of Faith automates its 15-foot entry save for 20 radiant damage (half on a success); these ship as GM rulings:
  - **Total-damage end condition:** the guardian vanishes once it has dealt 60 damage. `maxApplicationsTotal` is authored (Oil Flask) but no runtime reads it, and it counts applications, not damage.
  - **Hostility filter:** the guardian spares the caster's allies through the cast-time unaffected pick, not a hostile-to-you filter.
  - **Creature-kind aura with proximity execution:** Antipathy/Sympathy's designated kind of creature, its frightened or charmed approach rules and its repeat saves (`proximityRule` compiles into character facts only).
  - **Stored spell with a declared trigger:** Contingency.
- **SUMMON manifests:** creature-summoned allies. Faithful Hound's turn-start bite, bark and dismissal ship as a GM ruling (SPELLS-4.T2w); an automatic source-turn-start attack by a summon is not built.
- **Containment:** swallow (Purple Worm, Kraken, Remorhaz, Tarrasque, Giant Frog and Toad; ships as a GM ruling beside the attack damage, no containment, acid or regurgitation piece) and engulf (Gelatinous Cube Engulf and Ooze Cube; ships as GM rulings beside the authored save and damage).
  - **Save over passed-through creatures (N4 PASSAGE, SPELLS-33.T6a2):** a save aimed at the creatures a source moves through (Gelatinous Cube Engulf). Chosen-creature saves need an Unlimited, Touch or 1 ft+ range, so the action stays refused at compile on the bounded shape and the GM runs it from the ruling (user, 2026-10-31, D202). Water Elemental Whelm leaves this entry: it becomes a self-centered area (SPELLS-31.T6w).
- **Held-creature riders (SPELLS-33.T6a3, D187a):** the grapple, start-of-turn damage and held-only targeting are data; these ship as GM rulings or description:
  - **Auto-hit on a held target:** the Marilith Tail's automatic hit against the creature it grapples.
  - **Reel held creatures:** the Roper pulling each creature it grapples 25 feet toward it.
  - **Hold-scoped grants (ATTACK-5.T4 ruling, 2026-10-27):** the Roper Tendril's disadvantage on Strength checks and saves lasts only while it grapples. That disadvantage would also apply to the held creature's Athletics escape attempts. It ships as a GM ruling beside the hold. Automating it needs an ActorRelationship module that ties an APPLY_GRANT's lifetime to the hold.
  - **Hold end-after-N conditions (SPELLS-33.T6n2 ruling):** the Stirge detaches after draining 10 hit points, and the Purple Worm and Kraken regurgitate after taking 30 damage in one turn. These ship as `MANUAL_ADJUDICATION` riders. The source-turn recurrence (T6n2) and the hit point loss (T6n2b) automate; the counter that ends the hold does not. Any creature's action to detach the Stirge stays a ruling.
  - **Damage transfer to a held creature:** Cloaker Damage Transfer.
  - **Damage to a grappler and touch retaliation:** Barbed Devil Barbed Hide.
  - **Adhesion on contact and its escape penalty:** Mimic Adhesive (Object Form Only). The Pseudopod hit grapples a Huge or smaller target at escape DC 13 in either form (SPELLS-33.T8a, Q30c). Adhering to anything that touches the mimic, the object-form gate and the "disadvantage on ability checks made to escape" stay description; the ESCAPE_CHECK module has no roll influence. Automating the penalty needs an escape-check roll influence authored on the hold.
  - **Pin (SPELLS-33.T8a, Q30b):** the Grappler feat's Pin (a second grapple check, then both creatures are restrained until the grapple ends) is a GM_CHOICE ruling. Automating it needs a relationship outcome that also imposes conditions on the source.
- **Creature forms beyond Wild Shape:** Change Shape, lycanthrope and vampire shapes, Misty Escape.
- **Extra reactions and reaction denial; terrain and underwater predicates; spell negation and storing; partner-bound grants (Nightmare rider resistance, Shield Guardian amulet bearer and damage transfer); body-control swap (Ghost Possession); attackable body parts (Hydra heads, Roper tendrils) and damage-triggered splitting (Black Pudding, Ochre Jelly).**
- **Effect-tag save qualifiers (SPELLS-33.T4j):** Turn Resistance ("advantage on saves against effects that turn undead") is a GM ruling. Automating it needs a save scope keyed on an authored effect tag, with Turn Undead's save carrying the tag once it converts (SPELLS-31.T4m).
- **Destructible held objects (SPELLS-4.T2m2b):** the Net automates as a source-independent restraining relationship, but its "destroyed by 5 slashing damage (AC 10)" clause and its formless-creature exclusion are description only. An object that can be targeted and damaged on the board would automate them.
- **Drop to 0 hit points and self-heal on a kill (SPELLS-33.T4i4b):** a REDUCE_TO_ZERO_HIT_POINTS outcome with its own persisted application kind (untyped, so resistance does not halve it, and dying rather than dead for Characters), plus a source self-heal when its target dies. Death Glare ships as a GM ruling with its target requirements kept; Consume Life automates its save-gated KILL and the wisp's 3d6 regain is a GM ruling. The Massive Damage system-shock rows that drop a creature to 0 hit points (ATTACK-16) also ship as GM rulings inside the automated table until this lands.
- **Rare class senses and riders:** Blindsense, Feral Senses, Witch Sight, Retaliation, and the One with Shadows light gate.
- **Save scopes by damage type and by illusion (SPELLS-32.T4j):** Dwarven Resilience gives advantage only on saves against the POISONED condition, not on saves against poison damage such as a breath weapon. Duergar Resilience covers saves against magic but has no separate illusion scope. Automating them needs a save scope keyed on the effect's damage type and an illusion school or tag on the source.
- **Retire unused size codes (RULES-2.T9f1):** the dnd5e size table still lists FINE, DIMUNITIVE (misspelled), GIANT and COLOSSAL, which no SRD content uses. Removing them needs a data check and a reseed.
- **Non-d20 check resolution (RULES-2.T12, D195):** the neutral check settlement is d20-shaped (ADR 0039 decision 2), so the portability tracer's Fate-like check runs its graph through it. A second System with its own dice (4dF, dice pools) needs a settlement seam that takes the roll shape from the System, which means an ADR 0039 amendment.

### Multi-creature summons as separate tokens (D200, 2026-10-30)

A multi-creature Conjure spell makes one token per creature, each with its own hit points and attacks, sharing one group initiative roll. Until then these spells make one group token.

## Other future enhancements (parked)

- A hold that carries modifiers, so a hold can stop only reactions or only bonus actions. Today a hold can only give its target conditions, and an attack whose hit applies both a hold and a modifier grant is refused (`modifierGrantPlan`, `packages/rules-runtime/src/systems/dnd5e/effectActionCompiler.ts:974`: "D&D attacks apply one active effect on a hit."; RULES-9.T8).
- Eyebite authored from core options (choice of effect, per-turn re-target, distance end) reusing the SPELLS-29 flee rider.
- A plane model, so planar banishment (Divine Word's return of extraplanar creatures, and similar effects) can run instead of being description-only (SPELLS-4.T2i ruling, 2026-10-20).
- Test hygiene after MOVE-1.T1c: four apis fixtures still patch SRD weapon attacks into reactions to test reaction effects. They are `movementReactionEffects.ts`, `automaticCharacterMovement.ts`, `encounterAction.ts` and `movementReactionCharacterEffects.ts`, all in `apps/apis/tests/fixtures/`. Rebuild each on the real SRD opportunity attack or a test-authored Creature, as `movementReaction.ts` now does.
- Builder Proficiencies and Starting Equipment card polish, deferred from the BUILDER-2.T1 critique (2026-11-30, `.impeccable/critique/`).
  - Empty-select placeholders. `AppMultiSelect` squeezes placeholder text to a couple of characters, so the shared primitive's field width needs fixing first.
  - A link from "Make your equipment choices on the Equipment step." to that step.
  - A narrower label column in the Proficiencies card on wide screens.
  - A clearer difference between the tinted summary cards and the feature cards in dark mode.
  - A stronger unchecked radio ring on the Equipment step's package-or-gold cards in dark mode (BUILDER-2.T4 critique, 2026-12-01, `.impeccable/critique/equipment-step-choice.md`).
- Sheet touch and selection polish, deferred from the SHEET-1.T5 critique (2026-12-01, `.impeccable/critique/sheet-interaction/notes.md`).
  - Skills table header cells touch each other at 375 px.
  - 44 px touch minimum for the "All" filter chip (40 px), the Spells search input (36 px) and "Change portrait" (24 px).
  - A way to select text inside stretched Sheet cards.
  - A phone capture of the Features tab: the phone fixture ignores `initialTab`.
  - A "0 of N chosen" count on proficiency choices.

### Adventure Module Packages

Allow creators to assemble reusable Game-System-bound packages for GMs from existing UUID-backed
content: NPCs, Encounter Blueprints, maps, handouts, reference material, and Campaign preparation.
Packages compose and share existing authored objects; they do not introduce another mechanics engine,
historical source versions, arbitrary scripts, or user-created Game Systems. Define licensing,
ownership, dependency updates, installation, and Marketplace behavior only after the core rules
lifecycle and Encounter Blueprint model are accepted.

- Rich chat extensions: typing indicators, reactions, threads, and attachments.
- Semantic note links/hover tooltips (campaign places, people, and lore references).
- Multi-calendar support and reversible GM clock editing.
- Additional notification channels beyond Phase 05 in-app/email and Phase 11 native push.
- Structured Campaign knowledge beyond notes: NPCs/people, places/settlements, factions, quests/conflicts, relationships, timelines, and player-knowledge versus GM-secret projections.
- Session-prep templates that a GM can customize or duplicate after the flexible Phase 06 prep blocks prove useful; no single prescribed prep method.
- Scheduling polls, recurring-session generation, external calendar subscriptions, and delegated scheduling roles after the Phase 06 schedule and RSVP model is proven.
- Privacy-aware post-session feedback such as stars/wishes or anonymous safety check-ins after the table-safety policy and moderation boundaries are defined.
- Professional-GM retention, onboarding, schedule-health, and table-performance analytics after paid-table operations produce enough data to define honest metrics without ranking GMs prematurely.
- Travel planning, weather, encounter/name/treasure tables, and other system-aware GM quick generators.
- Campaign-wide search and backlinks across notes, sessions, Characters, authored content, handouts, and future world entities.
- “View as player” and deliberate co-GM/assistant-GM roles with a separate permission model rather than treating every helper as the owner.
- Ambience libraries, playlists, scene audio, and player presentation controls after the VTT/media usage model is known.
- Optional session recording, transcription, recap drafting, and continuity extraction only after consent, privacy, retention, and cost policy are approved.
- **Creature forms, later pieces (SPELLS-28):** the form's defenses, speeds, senses and proficiency merge (rest of T4d), a per-form authorable retained-ability set (Polymorph replaces mental scores), object forms, True Polymorph permanence and Shapechange re-form.
- Home-base, settlement, bastion, faction-reputation, and downtime trackers after Campaign and Vehicle ownership seams are stable.

- **Innate conditions on Character actors in the Encounter list (SPELLS-33.T4de).** A Character's innate
  condition (a custom feature's `CONDITION` option) is read by every rule through `heldConditionIds`, but
  the Encounter projection appends innate rows for Creature actors only; a Character's shows on its Sheet.
