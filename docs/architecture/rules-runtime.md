# Shared rules runtime

> **Status:** canonical current guide for `packages/rules-runtime` and its callers. Anything not yet built is labeled target or "not built" in place.
>
> **Scope:** the pure Rules Kernel, System capability contracts, published definitions, execution, frozen occurrences, decisions, receipts, and who calls the runtime
>
> **Update when:** graph contracts, primitive ownership, System capabilities, publication, occurrence, replay or receipt behavior, the package export surface, or a caller changes
>
> **Verification:** `packages/rules-runtime`, `packages/encounter-persistence`, `apps/session-worker/src` (`native*`, `room*`), `apps/apis/convex/{content,characters,encounters}`, `apps/web/src/domains/characters/builder/evaluation`, ADRs 0023-0026, 0029, 0034-0036, 0038, and the RUL-9 rules audit

The Rules Kernel (`packages/shared/src/domains/rules`) is a pure execution library. It walks a validated
bounded graph, accepts explicit facts, random evidence and decisions, and returns typed proposals and a
trace. It does not authenticate users, read persistence, generate randomness, mutate aggregates, or know
D&D vocabulary. `packages/rules-runtime` wraps the Kernel with schema validation, installed System
modules (D&D 2014 today), and the pure Encounter, Character and Sheet calculations that callers share.
It owns no store and no transaction.

Validation happens where data enters: publication validates definitions, and stored records (active-effect
records among them) are parsed when they are read. Values the runtime builds from them are not parsed again.
The Character policy facts and action model (RELIABILITY-21.T33), and the grant fold's input and output and the
policy output (PERF-6.T7), are built in their schemas' canonical form, and
`characterRulePolicyParseParity.test.ts` holds each of them equal to its parsed form.

```mermaid
flowchart TD
  Draft["Typed authored draft"] --> Publish["Validated publication (Convex, authoring package)"]
  Publish --> Current["Current immutable definition"]
  Current --> Snap["Content snapshots (R2)"]
  Facts["Authorized stored inputs + explicit evidence"] --> Execute["rules-runtime execution"]
  Snap --> Execute
  Execute --> Decision{"More input required?"}
  Decision -->|yes| Freeze["Frozen occurrence + bounded decision contract"]
  Freeze --> Resume["Authorized resume with exact version"]
  Resume --> Execute
  Decision -->|no| Proposal["Validated typed proposals"]
  Proposal --> Commit["Owning authority transaction (room SQLite or Convex)"]
  Commit --> Receipt["Exact idempotent receipt"]
```

## Callers

- **Session Durable Object** (`apps/session-worker`): the `native*` modules (`nativeEncounterRules`,
  `nativeEncounterTurn`, `nativeEncounterMovement`, `nativeCharacterRules`, `nativeCheckAction`,
  `nativeContest`, and the Concentration, Cleaving and maintenance modules) plan and execute Encounter,
  movement and Sheet-play rules from the room's SQLite inputs, and the `room*` modules commit the results
  there. Held Sheet play runs through `roomCharacterSheetCommands` and `roomCharacterWrites`. See
  [live sessions](live-sessions.md) for the room protocol, ordering and recovery.
- **Browser Builder** (`apps/web/.../builder/evaluation/builderEvaluator.ts`): evaluates a Character over
  the content snapshot objects of its manifest with `createLazySnapshotReaders`,
  `resolveSnapshotCharacterBuilderPayload` and `previewSnapshotCharacterBuilder` (ADR 0036).
- **Convex Builder commit** (`characters/commit`, `characters/referencedContext.ts`): re-evaluates the
  Character on the server from the referenced current publications through
  `assembleCharacterReferencedBuilderContext`. It is the authoritative check behind the browser's
  evaluation.
- **Other Convex use:** publication and reads that need pure rules code. `content/definitions` composes
  `@artificer-toolkit/authoring/reusableDefinitions`; `content/systems` serves System capabilities from
  `platformRulesRuntime`; Sheet and Campaign Sheet queries and commands use `rules-runtime/character/*`;
  `encounters/actionChoices` and the disarm selection read action sources, economy and wield conflict;
  projection reads use `encounterProjection` and `encounterPlayerProjection`. Convex no longer runs
  per-command Encounter rules: that path was deleted in A35-S6c3
  ([ADR 0035](../adr/0035-room-authoritative-live-encounters.md)).
- **`packages/encounter-persistence`:** admission, persistence writers, receipts and projections for
  Encounter state, over a store interface. It depends on this package, never the reverse; see
  [persistence](persistence.md).

## Package surface

`packages/rules-runtime/package.json` exports `"."` (the `rulesRuntimeService` module only:
`createRulesRuntimeService` and its error classes) and `"./*"`, which maps any module path under `src` to
`dist` (for example `rules-runtime/encounterActionSources`, `rules-runtime/character/sheetPreparation`,
`rules-runtime/systems/dnd5e/attackKind`). Consumers import focused subpaths, not the root. Build the
package before tests that import newly added modules.

| Area                          | Modules                                                                                                                                                                                             | Owns                                                                                                                                                                         |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Execution wrapper             | `rulesRuntimeService`, `platformRulesRuntime`, `platformPolicyModules`, `systemCapabilityRegistry`, `*Capability*`, `platformEncounterPolicy`, `platformCharacterPolicy`, `random`                  | Schema-aware Kernel execution, frozen-graph admission, installed System lookup by System UUID, fail-closed System capability registries                                      |
| System vocabulary             | `platformSystemCoreCodes`                                                                                                                                                                           | The installed Systems' code lists (`systemCoreCodeRegistry`); loads no play execution, so authoring reads it                                                                 |
| Systems                       | `systems/dnd5e/*`                                                                                                                                                                                   | D&D 2014 policy, action compiler, grant fold, modifier scope, concentration, lifecycle and optional-combat policy                                                            |
| Character                     | `character/*`                                                                                                                                                                                       | Context and Sheet preparation, Builder catalogue/eligibility/reconciliation/readiness/payload, snapshot readers, Sheet commands, rest, roll, projection, rule-fact composers |
| Encounter actions             | `encounterAction*`, `encounterBasicActions`, `encounterDisarmPreparation`, `encounterWieldConflict`, `encounterCleaving*`, `encounterConcentration*`                                                | Source resolution, mechanics preparation, economy, target policy, effects, receipts, warnings                                                                                |
| Encounter turn and initiative | `encounterTurn*`, `encounterInitiative*`, `encounterRecharge*`, `encounterLegendary*`, `legendaryActionEligibility*`                                                                                | Initiative graphs and settlement, turn effects, Recharge, Legendary Actions                                                                                                  |
| Encounter movement            | `encounterMovement*`, `encounterSpatialMovement*`, `movementReaction*`                                                                                                                              | Path timeline, Passage contacts, reaction discovery, decision and settlement planning                                                                                        |
| Encounter state               | `encounterActor*`, `encounterMechanicsBatchPlan`, `encounterCharacterMechanicsBatch`, `encounterScalarReductions`, `encounterProjection`, `encounterPlayerProjection`, `encounterCombatPerception*` | Actor facts and state, outcome folds, projection, perception                                                                                                                 |
| Snapshots and misc            | `contentSnapshots`, `contentCatalogue`, `campaignClock`, `sceneGridPolicy*`, `targetBoundActiveRuleEffectExecutor`, `characterRuleActionSystemAdapter*`                                             | Content snapshot build/index shapes, clock boundaries, grid policy, frozen active-effect execution                                                                           |

Everything here takes structural inputs (domain types, injected readers, ports). None of it imports
Convex contexts, database rows, or Worker APIs, so the room and Convex run the same functions.

**Installed-System classification (RELIABILITY-6.16, current).** Generic Worker, encounter-persistence
and rules-runtime code never imports the D&D Concentration maintenance id or melee classification. It
asks the installed System for the Run's `gameSystemId` through `platformRulesRuntime`:
`requireInstalledConcentrationMaintenanceDefinitionId` and `isInstalledMeleeAttackTrigger`, both
registered by the System's runtime tier (`systems/dnd5e/runtimeTier`). An unknown System fails
closed.

### SRD effect compile golden (current, RULES-2.T2)

`packages/rules-runtime/src/__tests__/srdEffectCompileGolden.test.ts` compiles every authored SRD Effect, found by
parsing nodes with the authored Effect schemas, through the entry point its owner uses in play, and compares one line
per Effect with `__tests__/__golden__/srdEffectCompile.golden.txt`, sorted by Effect id: `<effect id> <owner kind>
<owner label> | <outcome>`.

- `CREATURE`: Creature action discovery (the Encounter's path), then `compileEncounterFeatureActionPlan`. An Effect
  discovery does not list as an action reads `NOT_A_DISCOVERED_ACTION`. The checksum includes the Effect's real id.
- `CHARACTER:<subject>`: a Character action descriptor over the compiled Effect, then
  `compileExecutionPlan`, at Character level 20 and, for a spell, its own level. The Effect is compiled under the
  descriptor's fixed id, so the checksum does not depend on the Effect's own id.
- Outcome: `SINGLE_GRAPH <graph checksum> nodes=N outputs=M`, `TEST_OUTCOME test=<checksum> nodes=N outputs=M
  outcomes=[<path>=<checksum>,...]` or `REFUSED <error name>: <message>`.
- Scaling variants of a Character-owned Effect (`<id> @L1`, `@L5`, `@L11` at that Character level, `@U9` for a leveled
  spell upcast to 9th level) appear only when their outcome differs from the base line. Most scaling is bound at
  execution from facts, so few variants differ; a new one is a scaling change.

Reading a diff: a changed checksum means the compiled graph for that Effect changed; changed `nodes`/`outputs` show
its size; `SINGLE_GRAPH`/`TEST_OUTCOME` flipping is a plan-shape change; `REFUSED` or `NOT_A_DISCOVERED_ACTION`
appearing or disappearing is a support change; a variant line appearing or vanishing is a scaling change. A refactor
slice (RULES-2.T6a-f) must keep the file green. If a line must change, the slice's review explains every changed
checksum and reseeds development data in the same change, because published graphs and frozen occurrences carry
these checksums. Regenerate with `vitest run -u` on that test only. Passive Creature traits compiled by other
adapter methods (zones, damage grants) are not covered.

### Authored path results (current, RULES-4a; ADR 0043)

Every authored effect path holds its results in `results`, and `selectionKind` says what an entry is: a result
block (`FIXED`: every block applies, sorted by `order`), a choice option, a roll-table row, a hit-point tier or a
failed-by row, each of which holds `resultBlocks`. `resolvePathResults` in `packages/shared/src/domains/effects/compilers/effect.ts` is
the only code that reads `results` by `selectionKind` to reach a block; every other reader takes its resolved lists.
Authoring and display code may branch on the kind to show the choice. The compiled entry shape did not change: a
later block of one list takes `entryOrder` after the blocks before it. A `REPEAT_SOURCE_PATH` offer embeds the
authored Effect it repeats, so that copy has the same shape. A `REDUCED_TO_ZERO_BY` gate names a damage outcome of a block of the same list
(`checkResolvedResults`, `packages/schema/src/effects/effect.ts`). A published path holds at least one entry in `results`, and every option, row and tier at
least one block in `resultBlocks`; a draft may hold an empty list, and the form marks it as a required field.

### Effect-action compiler module map (current, RULES-2.T6f)

`systems/dnd5e/effectActionCompiler.ts` compiles an authored Effect and holds the adapter. Its operation registry and
its runtime interpretation (the code that re-checks a committed graph's evidence and returns the applications) live in
sibling modules. Imports run one way, down this list; no module imports the compiler, and none re-exports another's
names.

| Module                           | Owns                                                                                                                                                                                                                                                                 |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `effectActionContracts`          | The `DND5E_*` operation and fact keys, the compiler error, the `Outcome` and path types, `Dnd5eCompiledEffectActionSource`, forced-movement collision encoding, node-id helpers                                                                                      |
| `effectActionOperationRegistry`  | Every `dnd5e*Operation` contract, their factories, and `dnd5eEffectActionCapability`                                                                                                                                                                                 |
| `effectActionOutcomes`           | `DND5E_EFFECT_OUTCOMES`: one outcome definition per `Outcome` kind (see the outcomes registry below), and the key sets interpretation derives from it                                                                                                                |
| `effectActionEvidenceChecks`     | Pure checks shared by interpretation: condition immunity facts, hit-point gate evidence, repeat-save condition ids                                                                                                                                                   |
| `effectActionInterpretation`     | `interpret`, `interpretDirect`, `interpretDirectProposal`, `interpretSpatial` and `testApplications`, which call one another and so share a module                                                                                                                   |
| `effectActionRepeatSaveEvidence` | `repeatedFollowUpSaveResultPath`: the repeat-save result path a committed save trace must carry                                                                                                                                                                      |
| `effectActionScalingFacts`       | `Dnd5eEffectScalingFacts`, built once by `dnd5eEffectScalingFacts` where locked facts enter the compiler; `scalingLevel`; the bounded exact-dice contract (`parseBoundedDiceConfiguration`, `boundedDiceTerm`)                                                       |
| `effectActionActivation`         | The activation aspect, `compileDnd5eActivation`: one action, bonus action or registered-trigger reaction, or a free action and whether a Feature charge is its cost                                                                                                  |
| `effectActionTest`               | The test aspect, `compileDnd5eTest`: nothing, an attack, a save, or a check against a fixed DC, a contest, passive scores or concealment; the result paths each test resolves to and the paths that hold a relationship's target                                     |
| `effectActionOutcomeAspect`      | The outcome aspect, `dnd5eDirectOutcomeEntry` and `dnd5eTestOutcomeEntries`: the one result an action that rolls no attack or save applies, and the results an attack or save applies on its paths, each entry under one rule set                                    |
| `effectActionTargetPolicy`       | The targeting aspect, `compileDnd5eTargeting`: Self (with a teleport reach), single, chosen list or fixed-size area, its range rules and whether the target must be willing                                                                                          |
| `effectActionLifetimeAspect`     | The lifetime aspect, `dnd5eLifetime`: the one plan that holds what an action leaves behind (sequential, repeated save, timed, relationship, recurring or concealment) and whether it holds an entry's lifetime; it builds the recurring and concealment plans itself |
| `effectActionPublishedGraph`     | `publishedGraph`: the published DTO (identity, checksum, definition) of a graph the compiler built                                                                                                                                                                   |
| `effectActionLifetime`           | `maintenancePlan` (the source actor's Concentration or named maintained effect), `durationPublishedGraph` (the graph a timed plan's duration publishes) and the grant consume and end trigger events                                                                 |
| `effectActionModifierGrants`     | `modifierGrantEntryPlan`: a modifier grant entry's active-effect plan, with its cast-level amounts, lifetime and maintenance                                                                                                                                         |
| `effectActionTestOutcomes`       | `boundedTestOutcome`, `specializedTestOutcome` and the dice damage and heal bonus validation a test path's outcome needs                                                                                                                                             |
| `effectActionTestPhase`          | `compileTestDefinition` (the attack or save test graph and its result paths), `withMovementInterruption` and the `TestPlan` it reads                                                                                                                                 |
| `effectActionDiceGraph`          | `diceGraphDefinition`: the rolled dice damage or heal graph of an outcome                                                                                                                                                                                            |
| `effectActionZones`              | `compileDnd5eZonePlacement`: every zone rule (D140, D142–D146, D153–D156) and the zone plan it assembles: a cast's zone pick, a placed or source zone, its bands, held condition, occupant bonus and placer grant                                                    |

The zones module imports the test-phase, outcome and lifetime modules above directly, as the compiler does.

**Aspect composition (current, QUALITY-15.T1 and T1b; ADR 0039 decision 1).** Activation, test and targeting compile
independently and are composed in the compiler's `activatedAction`, in that order, since the targeting aspect reads the test kind
(an attack needs a target other than its user; a save list names each creature once), which the direct path (`supported`), the test paths (`testPlan`,
`supportedTestPhaseKind`) and nothing else read. Each aspect refuses with its own rule, so a refusal names the aspect
that failed. Only cross-aspect rules live in the composition: an uncharged free action is taken on its user alone, a reaction aims no area (its trigger's
pending decision carries no aim), a Self range's teleport reach is read only by its user's own teleport, and a willing target needs an outcome a creature
accepts: one creature a grant, timed condition or check; a list a grant, bond or form. A single target on a Self range is its user, as the room's
single-target evaluator holds it, and so is an action that names no targeting on a Self range (QUALITY-15.T2); off a Self range an action
must name its targeting. The targeting aspect (`compileDnd5eTargeting`) also holds the room's evaluator limits: a creature
target names its disposition (any, willing or hostile), and a chosen-creature list needs a measured range, not Sight. Within those
limits the aspects admit combinations the shape ladders refused: a save its user makes under any activation, an area save as a bonus
action, a single-target save at a Sight range, and a reaction's save at a Touch, Sight or unlimited range
(`effectActionAspectAdmissions.test.ts`, with the room journey in `nativeRoomAreaAction.test.ts`). An area refuses with the one part it breaks:
its disposition, its hit-point pool or save, a zone save's creature-type filter, a missing shape, a shape its range does not
place, its range, or a size that is not fixed. An area that rolls no save and no hit-point pool is a GM ruling on each
creature it catches: its outcome must be a GM ruling, and the room commits it at once over the creatures its area catches, as it
does a hit-point pool (QUALITY-15.T3m, `nativeRoomAreaRuling.test.ts`). A reaction over an area stays refused as an unbuilt path, not a game rule:
the rules let a reaction catch an area, but its trigger's pending decision carries no aim yet (no SRD record authors one). The test aspect (`compileDnd5eTest`) owns what an action rolls and the result paths each test resolves to
(`DND5E_TEST_RESULT_PATHS`): a check lists the one check its user rolls, and a contest the checks its target may roll. The test
paths, the direct and check path, the outcome-path guards and the relationship hold paths (`dnd5eTestHoldPaths`) all read it; a
rolled test (an attack or save) adds the composition rules that its target is any creature and that a Self range bounds no
target (`effectActionTestAspect.test.ts`).

**Outcome aspect (current, QUALITY-15.T1d).** Direct and test results compose their entries independently, under one
entry rule in `effectActionOutcomeAspect`: an entry resolves directly, as one result or as a sequence or choice its
carriers hold, on a result path its test resolves to, with no range or targeting of its own, and outlasts its use (a
duration other than instantaneous, a lifecycle, or a maintained effect) only when a plan holds its lifetime. An action
that rolls no attack or save applies exactly one such result, or two when the save it repeats follows it (Power Word
Stun), and refuses with "one fixed direct result"; an attack or save composes every entry its plans and roll tables do
not hold, and holds at most one relationship, and refuses with "unique direct outcomes". Each refusal adds the one entry rule it breaks (no result, more than one
result, an uncarried sequence or choice, a path its test does not resolve to, a range or targeting of its own, or an
uncarried lifetime). What the plans carry
(`Dnd5eOutcomeCarriers`: a sequence's later results, a choice, an entry's lifetime) is the compiler's input to the
aspect: the single-graph test compile carries a sequence only when its plan holds the rest (a relationship or a removal
from play), the TEST/OUTCOME compile specializes every sequence result, and a direct result's lifetime is held by any
plan the lifetime aspect chooses other than a relationship. One rule set admitted one shape the separate ladders refused:
an attack or save result authored as instantaneous (`effectActionOutcomeAspect.test.ts`).

**Refusal classes (current, QUALITY-15.T2).** The SRD golden harness (`srdEffectCompileGolden.test.ts`) classes every
refusal message the corpus meets as a game rule, invalid input (incomplete or contradictory authoring, or a fact binding
given no resolved roll) or an unbuilt path, and fails on a message it has not classed. The unbuilt list may only shrink:
building a path removes its message from the list. QUALITY-15.T3d removed three: a bonus-only heal (`RESOLVED_HEAL`), a
willing list with a timed ruling, and a creature's two-action activation (authored as the free, charged use its
sibling Androsphinx already is).

**Cast picks and ruling sequences (current, QUALITY-15.T3c).** The golden plans a Character action through
`compileCastChoicePlans`, as the cast entry does, so a cast pick (D148) pins one
plan pair per option (`choice=[...]`) instead of refusing as "choice has no plan". `rulingSequence` also accepts a
SEQUENCE made only of GM rulings (Awaken, Contingency, Glyph of Warding): its first ruling leads as the action's result
and the rest sit beside it as manual-adjudication nodes bound to their own entries. Irresistible Dance's authored path is
a SEQUENCE (grant plus ruling), which the same split compiles. Imprisonment now refuses as UNBUILT: its remove-from-play
outcome has no plan, which the earlier golden hid. Timed-manifestation rows (object and creature forms) stay refused:
their data names no component or needs a new plan type, so they are not a lifetime-aspect gap.

**Creature picks in the golden (current, QUALITY-15.T3s).** A Creature row whose action authors a pick (D148) pins
`choice=[...]` through `compileCastChoicePlans`, as discovery compiles it. The Vampire Spawn Claws and the Vampire's
Unarmed Strike were refused as "relationship outcomes need a bounded hit" only because the golden planned the whole,
unpicked action. Each option's Grapple hold already compiles through `relationshipPlan` on the hit, so that UNBUILT
message left the list. `relationshipPlan` still refuses a relationship in an unpicked `CHOICE` group: until the pick is
made, the hit alone does not bound the hold.

**Golden fidelity and inert zones (current, QUALITY-15.T3b).** The golden compiles a Character spell Effect as the
product does: through `compileSpellEffect` (which carries the spell's Concentration onto the Effect, the one rule
`compileSpell` also uses) and, for an activated action, through `compileActionPlacement` (zone, then summon) before the
execution plan, the order of `compileCharacterActionEntryPoints`. A placed row pins as `ZONE_PLACEMENT` or
`SUMMON_PLACEMENT` with a checksum of the placement. Carrying Concentration exposed 15 spells whose Concentration has no
supported maintained effect (class UNBUILT); the golden had hidden them. A PLACED_SPACE or SOURCE zone that authors a
label and a shape but no component and no appear save is an inert zone: `inertZonePlacementPlan` places it with no trigger
modes, held for its duration by the cast's Concentration (`lastingZoneEntry`), so the table sees the area and a GM rules
what it does (Darkness, Silence). A zone without a label or shape is refused as invalid input. (QUALITY-15.T3o) The
corpus authors a shape for every inert SRD zone from its own text, with the existing shape kinds: Wall of Force, Ice and
Stone as a straight `WALL` of ten 10-foot panels, Gate as a `CIRCLE`, Forbiddance and the Magnificent Mansion entrance as
a `CYLINDER`, Mirage Arcane as a `CUBE` a mile on a side. Prismatic Wall stays refused as UNBUILT: it authors zone fields
the placement does not model (ordered layers and their destruction, proximity rule, light), and needs room behavior, not
data. (QUALITY-15.T3w) Oil (flask) poured on the ground compiles: its one component burns on `ENTER_OR_PASS_THROUGH` and
`END_TURN_IN_SPACE` with the component's `maxApplicationsPerTurn` 1 (the Run's per-turn count is keyed by zone and actor,
so both triggers share it), and `requiresIgnition` places the zone `unlit` until the GM lights it (`IGNITE_ZONE`, below).
Its timed duration (T3ag) has `startsAt: 'IGNITION'`: `planEncounterZoneTicks` counts nothing off an unlit zone, so the
oil's 2 rounds run from its lighting. A zone that needs lighting and lasts Campaign minutes is refused.
A zone that needs lighting has one component. The manifest-level `maxApplicationsPerTurn` and `placementSurfaceKind` keys
are deleted: the per-turn limit is the component's, and a level surface is the GM's call, as for Wall of Fire. A zone
outcome with no save deals one fixed damage row (`fixedZoneDamageGraph`) or rolls one damage dice row.

**Concentration spells re-authored onto existing plans (current, QUALITY-15.T3n).** Four of the 15 now compile with
their effect held by the cast's Concentration, through data alone: Silent Image is an inert 15-foot-cube zone, Arcane
Eye a stat-block summon (Tiny, flying, invisible, invulnerable, taking no space), Conjure Celestial a form summon on its
own initiative (Couatl or Pegasus; the 9th-level challenge rating 5 is not offered), and Calm Emotions a Charisma save
over a 20-foot sphere of humanoids whose failure holds a 1-minute timed ruling. Of the other 11, Conjure Elemental
and Conjure Fey now compile (below, QUALITY-15.T3x), and Barkskin (QUALITY-15.T3y) is a granted `ARMOR_CLASS`
`MINIMUM_VALUE` modifier of 16 on its target, a floor over the final Armor Class, shield and bonuses included. Delayed
Blast Fireball (QUALITY-15.T3y4) is an inert 20-foot-sphere zone at the chosen point, held by Concentration, beside
its "Detonate the Bead" GM ruling: the detonation when the spell ends, the 1d6 growth at the end of each of the
caster's turns and the touch-or-throw rider stay the GM's. Seven stay refused (UNBUILT, cited in the golden's
`REFUSAL_CLASSES`): their maintained effect has no plan type (animated objects, a stationary sensor, summoned lights,
tree travel, a repeat bolt, a movable damaging sphere, a zone attached to its target).

**A summon that turns hostile when released (current, QUALITY-15.T3x).** A form summon on its own initiative, of one
creature a form, may author `turnsHostileOnRelease`; the compiler refuses it on any other summon. The plan carries it
onto the summoned actor's `owner`. When the carrier ends (Concentration breaks or ends, dispel, expiry), the sweep in
`endOrphanedConjuredActors` does not remove that creature: it drops the `owner` (so control falls back to the GM and
the creature leaves its caster's Sheet Extras), flips its disposition (`HOSTILE` becomes `FRIENDLY`, anything else
`HOSTILE`), keeps its token and initiative place, and records the `SUMMONS_ENDED` command as "Summon released" with
`releasedActorIds`. Conjure Elemental (13 SRD elementals of challenge rating 5 or lower) and Conjure Fey (6 fey and 90
beasts of challenge rating 6 or lower, all fey) use it. GM rulings: which elemental suits the chosen area, the released
creature's 1-hour limit, and the higher slots' challenge rating. A carrier that lapses at its full hour also releases
rather than removes the creature.

**Flaming Sphere (current, QUALITY-15.T3y5).** The sphere compiles through data alone as a Concentration-held placed
zone: a 15-foot cube centered on the sphere's square (the space within 5 feet of it) whose one `END_TURN_IN_SPACE`
component makes a Dexterity save against the caster's DC for the scaled fire damage, halved on a success. Entering the
area does nothing.

**Moving a zone (current, QUALITY-15.T3y8).** A fixed placed-space zone its source maintains may author a `move`
(`activation`, `maxDistance`) on its ZONE manifest; the compiler carries it onto the placement
(`encounterZonePlacement.ts`) and refuses it on a zone that is not maintained, whose component only prices movement
or lends a benefit, or that acts only through its appear save; a zone that only marks its area moves too (QUALITY-15.T3x3: SRD Dancing Lights is a
5-foot light zone shedding dim light 10 feet, the lights combined as one form, moved 60 feet for a Bonus Action;
four separate lights placed from one cast and moved as a group are not modeled). The Run command `MOVE_ZONE` (actor, zone, destination) is admitted like any holder command: the Worker
(`nativeMoveZoneAction.ts`) checks the actor placed the zone (`sourceZoneMove`), measures the move from the zone's
center on the Scene grid (`zoneMoveWithinDistance`), spends the authored activation through the shared rule economy,
and `persistEncounterMoveZone` re-centers the geometry under a zone-version fence. Occupancy needs no separate path:
turn triggers read the current geometry, and moving onto a creature is not an entry. A GM undo restores the prior
geometry and returns the spent activation (`revertZoneMove`). The caster reaches it from the tabletop action
drawer's zone row (`CampaignTabletopZoneMoves.tsx`), listed as `zoneMoves` on the action choices (QUALITY-15.T3y8b). SRD Flaming Sphere moves 30 feet for a Bonus Action and
Moonbeam 60 feet for an Action, authored from core options. GM rulings, not authored: steering over barriers and pits, igniting
unattended flammable objects, the bright and dim light, and the unoccupied-space placement rule.

**A moved zone meeting a creature (target, QUALITY-15.T3y8c; not built, deferred by the 2026-11-17 QUALITY-15 freeze).** Moving a zone into a creature is the same
contact as a moving source carrying its zone onto one. `collectSpatialMovementCandidates` already raises it for a
TOKEN-anchored zone whose source moves (`sourceMoved`). In the target, `MOVE_ZONE` runs that collection with the
zone's own move path and settles its contacts through the spatial movement settlement, persistence and undo, with the
same zone-save roller as every other zone contact. Two generic authored options make Flaming Sphere's SRD text data:

- a zone interaction kind for "the zone moved into this creature", distinct from a creature entering, which is all
  `ENTER` covers today;
- a zone-move option that stops the move at the first creature it moves into. The stop happens on contact, whatever
  the save result. The move's activation is its per-turn budget, so the stop also spends it.

The seams and size are recorded in the future-enhancements rider "QUALITY-15 zone and summon edges".

**Lifetime aspect (current, QUALITY-15.T1c).** One model, `dnd5eLifetime` in `effectActionLifetimeAspect`, chooses
the plan that holds what an action leaves behind, by precedence: a sequential composition (D156), a repeated follow-up
save, a timed condition, grant, link, form or GM ruling, a relationship, a recurring result, then a concealment. The compiler
supplies its own plan builders as `Dnd5eLifetimeCandidates`; the aspect builds the recurring and concealment plans.
Every reader asks the model: the active-effect plans (`dnd5eActiveEffectPlans`, which freezes a repeated save or a
turn-end gate as its save, a timed plan as its duration, a relationship as its own graph, and a recurring result or
concealment as the action's graph), the action graph (`compileEffectActionGraph`), the Concentration check, the direct
result sequence, a roll-table row (a repeated save or a duration) and the outcome aspect's lifetime carrier. A
relationship holds its hold until its own release, so it holds no entry's lifetime (`holdsEntryLifetime`), and a save or
duration plan beside it is refused. A Hide's check settles its concealment (`createEncounterConcealmentEffect`,
`concealmentCheckSettlement`) with no maintenance link, so a concealment under Concentration or a named maintained
effect is refused by the aspect. The model refused two shapes the ladders admitted: a concealment under Concentration,
whose plan carried a maintenance its settlement dropped, and a used hold whose result block authors a recurrence its
relationship plan dropped (`effectActionLifetimeAspect.test.ts`). The execution plan's routing asks the model too, and
only for a rolled test: a recurring lifetime, or a relationship that is the action's only result, compiles as one graph
(the aspect's `holdsWholeGraph`). An action with no rolled test is one graph before any plan is built, so its source (which carries
no cast level) never reaches a candidate that needs one.

The neutral `shapeMeasurement` module, outside `systems/dnd5e`, holds the shape geometry both the area target policy
and zones read: `shapeExtent` (the measurement that sizes each shape kind) and `scaledShapeMeasurements` (which of a
shape's measurements scale, and by what). Which sizes may scale stays System policy.

The scaling facts are validated at that one boundary: a level the contract carries is a positive safe integer, class
levels are a validated map, and the roll mode is always present. Downstream compiler code reads them without re-checking.
A parsed dice configuration is one bounded term plus its flat modifier, so callers never re-check the term's bounds; only
a critical hit's doubled count is re-bounded.

All eight are D&D 2014 policy (their keys, messages and facts name D&D), so they stay under `systems/dnd5e`. The
first neutral piece is the outcomes registry below; the interpretation dispatcher is a later RULES-2 step once the
compiler stops naming D&D facts. Each file stays under the 1,500-line budget, and the golden above gates every move.

### Effect outcomes registry (current, RULES-2.T6c1–T6c2; ADR 0039 decision 1)

The neutral `effectOutcomeRegistry` replaces the per-kind proposal-node ladders. An `EffectOutcomeDefinition` names
one outcome kind's direct proposal, its path-gated proposal (or null), its payload bindings and output ports, and
whether it changes stored target state. Every phase builds its node through `effectOutcomeProposalNode`: `DIRECT` (no
test, or the selected outcome graph of a split test) or `PATH_GATED` (a branch of an inline test, which adds
`resolvedPath` and `authoredPath`). So an outcome composes with any test phase without a per-kind branch, and a new
kind is one registry entry. `pathGatedProposalOperation` wraps any direct proposal contract into its path-gated form:
authorized only while the base authorizes and the System's path rule holds (`dnd5eResultPathSatisfies`: the exact path,
or a critical hit satisfying a hit).

`systems/dnd5e/effectActionOutcomes` holds the D&D entries. Interpretation derives its maps from them: path-gated to
direct proposal, the direct outcome keys and the stateless keys (outcomes an active effect, the room or the triggering
event owns, which settle no target application). A path-gated proposal's interpretation re-checks every published
literal of its payload, then interprets it as its direct proposal.

`MODIFIER_GRANT`, `ACTOR_LINK`, `CREATURE_FORM`, `CONCEAL` and `DETECT_CONCEALED` have no path-gated form: their state
lives in an active-effect plan, not in the test graph. A plan authored on a test's result path carries a **result
gate** (current, RULES-2.T6d1): `resultGate.paths` lists the resolved paths that make it, which the System compiler
fills from its path rule (`dnd5eResultGate`: an authored `ON_HIT` lists `ON_HIT` and `ON_CRIT`). The neutral
`prepareRecurringActiveEffect` makes the effect only when the test's `d20.resultPath` is one of them, for every
contribution kind, with no System import. It replaced the per-kind `grant-authored-path` and `form-authored-path`
facts; a relationship keeps `relationship-authored-path` only as its application trace's `authoredPath`. So a grant
on a hit or a miss, and a link or a creature form on either save result, compile under a test. `CONCEAL` and
`DETECT_CONCEALED` stay refused under an attack or a save, for a rule: they are settled from the holder's own check
total, which neither test produces. `KILL` under a test is limited to hit-point tiers, a reduced-to-0 gate and the
action's own failed save (Will-o'-Wisp Consume Life, SPELLS-33.T4i4b), which is also a rule: a hit alone never kills.
A nested follow-up save's band still needs a gate to kill.

**Effect lifetime (current, RULES-2.T6d1).** An active-effect plan's lifetime is its neutral fields: the clock
(`recurrenceStage`, `initialRemaining`, `tickAnchor`), the repeat (`saveThresholds`, `lifecycle.repeatTriggers`), the
ends (`lifecycle`) and `resultGate`. D&D builds the repeated save of every follow-up flavour (the action's own
recurring save, a failed save's or a cast's follow-up, a hit's nested save, and a placed zone's save) through one
builder, `dnd5eRepeatSave` in `systems/dnd5e/effectActionFollowUp`: ability, pinned DC (a fixed DC in the plan, the
caster's DC as a cast fact), request node, held and escalating conditions, and the perception roll influence or
attempt gate. `conditionDurationTurns` there is the one turn count for a timed duration. The compiler picks a plan
through `repeatingFollowUpSavePlan` (the save repeats) and `timedActiveEffectPlan` (the duration counts) in one order,
shared by `dnd5eActiveEffectPlans` and the Concentration check.

**A hit's nested save (current, RULES-2.T6d2).** `immediateFollowUpSaveGraphDefinition` rolls the nested d20 and
the save's one shared damage roll, then composes each band (`ON_SAVE_FAIL`, `ON_SAVE_SUCCESS`) from the outcome
registry as path-gated proposals on `nested-save-test`'s result path, so any outcome the registry admits under a test
works on either band ("half as much damage on a successful one" is the success band's `multiplier: 0.5`). Each
band's conditions read their own path's immunity facts in authored order, one fact for each different condition.
Interpretation verifies each nested proposal against its path-gated operation
(`dnd5ePathGatedProposalOperations`) and settles it as its direct operation with the nested paths kept. A halved roll
of 1 proposes 0 damage.

**A gated nested-save band (current, SPELLS-33.T4i3d).** A band of an immediate, one-time, non-repeating follow-up save
may carry the one gate table's gates (`TARGET_HIT_POINTS_AT_MOST`, `REDUCED_TO_ZERO_BY`); the schema refuses a gate on any
other save. `effectActionNestedSave.ts` owns the nested-save graph. A gated band adds a `nested-save-gate-<band>` node
(`dnd5e.nested-save-gate`, PURE) that takes `nested-save-test`'s `resultPath` plus the gate-table inputs and republishes
`resultPath` only when `gatesAdmit` holds, otherwise `GATE_CLOSED`, which no authored path satisfies. The band's outcomes
bind `resolvedPath` to that output, and `interpretDirect` re-executes the gate node and checks `gateEvidenceIsValid`.
A `KILL` is admitted in a band only when the band is gated; `REDUCED_TO_ZERO_BY` names the band's first damage outcome,
which is dealt ungated, and holds the outcomes after it. Forced movement and HP-maximum reduction
are unsupported on a gated band. The save is still rolled for targets outside an HP band, with no effect.

**Revive (current, SPELLS-4.T2g1, D177).** `REVIVE { valueKind: 'FIXED', amount } | { valueKind: 'MAXIMUM' }` returns a dead target to a fixed number of hit points (never above its maximum) or to its maximum
and clears its death saves (`deathSavesAfterRevive`, beside `deathSavesAfterHealing`, which cannot raise a dead Character). A target is
dead (`isTargetDead`) at 0 hit points with three failed death saves, or with no death saves at all (a Creature). The registry's `DEAD`
target precondition raises the overridable `TARGET_NOT_DEAD` admission warning; an unmet fold applies nothing (`applied: false`). The
receipt is a `REVIVE` mechanics row on the existing seam, so Undo restores the dead state; a revived Creature's `defeated` clears through
`nextEncounterActorDefeated` and initiative needs no new logic. Revivify, Reincarnate (1 hit point; the new form stays a `GM_CHOICE`
adjudication) and True Resurrection (maximum) are authored from it. Eligibility checks and Resurrection's year-of-death cost stay
description-only. `stepDown` and the poison and disease clauses are SPELLS-4.T2g2.

A test admits the same target-only outcomes the direct path does (RULES-2.T6c2): `STABILIZE`, `MANUAL_ADJUDICATION`,
`ADD_SPEED_TO_MOVEMENT`, a target's `DEPART` (a linked-location or special-destination teleport), `REVIVE` and`nHIT_POINTS_TO_ZERO`, alongside the
damage, heal, condition and hit-point-tier `KILL` outcomes. `dnd5eTargetOnlyOutcome` is the one home for that set, so
the compiler's direct and test admissions cannot drift. The commit-side readers (`executionAddsSpeedToMovement`,
`executionTeleportAllowance`, `executionCancelsTriggeringEvent`) find their proposal through
`dnd5eResolvedProposalTrace`: the direct key, or the path-gated key only when its trace output is authorized, so a
test that resolved to another path commits nothing. Under a test, two outcomes stay refused for their own rule: a self
teleport, which takes its reach from a self-targeted action's range, and `CANCEL_TRIGGERING_EVENT`, which belongs to a
spell-cast reaction and a spell-cast reaction is never a test activation.

**Direct outcome dispatch (current, RULES-2.T6e).** `supported()` checks the action's shape once, then hands the
authored outcome to `DND5E_DIRECT_OUTCOMES`: one entry per authored outcome kind, with no ladder around it. A kind with
no entry is not a direct outcome. An entry receives the resolved inputs (`onList`, `selfTeleport`, whether a grant, link
or form plan exists). A chosen-creatures list runs the action's one graph on each creature, so it carries any outcome
that lands on its target (RULES-2.T6e2: condition, kill, stabilize and manual adjudication too); `offList` refuses the
outcomes that act on the actor or the triggering event (a Dash's added speed, a teleport allowance, conceal, detect,
cancel). Every compiled graph is published through one helper, `publishedGraph`. Two
admissions changed:

- A Legendary Action option is `FREE`, and the Feature charge it spends is its cost. The activation aspect
  (`compileDnd5eActivation`) marks such an option `charged`; the composition (`activatedAction`) refuses an uncharged
  free action on anyone but its user, for direct and test actions alike (QUALITY-15.T1). So a charged free save option (Wing Attack's authored shape) compiles under
  its save. When its area is centered on its owner, or is a point or direction its controller aims, the turn end
  delegates it to the area coordinator as its own rule-raised root (SPELLS-33.T4l3, SPELLS-15.T1, D197;
  `delegatedLegendaryOption`, `raiseRoomDelegatedLegendaryAction`). An aimed option carries its `area`, the answer
  carries the `aim`, and the Run marker keeps it for the root's target and admission.
  The area root is an ordinary area command, so its save window pauses the turn through the save-window machinery
  (T4c1b) with no second pause path: the die-holder's D20 window and the area's saves each leave the continuation
  pending, and the next turn begins only after the last is answered (SPELLS-15.T2). The Decision drawer aims the cone
  or point on the map (`LegendaryAreaAim`, owned by `CampaignVttStage`), hides itself while aiming and sends the aim
  with the Legendary answer.
- A direct entry authored as a sequence of one outcome (Haste) resolves as a single result does. Only a `CHOICE` group
  is refused there. The recurring-plan sites still require `SINGLE`, because no SRD record authors a recurring sequence
  of one.
- A test path's fixed outcome binds the result block's hit-point gate and damage-type suppression as a direct outcome
  does (RULES-2.T6e2, `testPathGates`). The gate belongs to a kill, condition or heal outcome
  (`refuseUnboundGate`, shared with the direct path); an outcome that binds none (dice, a hit-point maximum
  reduction), or a gate beside hit-point tiers, is refused rather than skipped.

## Ownership and publication

Game System adapters own rules vocabulary and policy, including D&D 2014. Reusable mechanics remain
portable typed operations. Code-owned operation keys, versions, validators and bounded graphs keep
authored data from introducing executable code or unbounded work. The System UUID selects the adapter;
labels, editions and catalogue codes never do.

Published authored roots and reusable definitions keep stable UUID identity. A reusable definition has at
most one editable draft and zero or one current published document. Publication atomically replaces the
current document, checksum and contract tuple and removes the draft; there is no historical revision
table or consumer-selectable pin. Issued occurrences keep their frozen execution evidence
([ADR 0024](../adr/0024-current-published-authored-content.md)).

`@artificer-toolkit/authoring/reusableDefinitions` is the single persistence-independent publisher. It
receives installed System capabilities, operation contracts, vocabulary and a store with atomic draft and
publication callbacks; Convex `content/definitions` and `content/definitionStore` supply the store.
Family keys live in `schema/shared/reusableDefinitionIdentity`: `rules-runtime-graph`, `sense`,
`rule-capability`, `condition-rule-state`, `rule-maintenance`, `initiative-policy`,
`dnd5e-encounter-lifecycle` and `dnd5e-optional-combat`. A family stores its own typed document: the graph
family holds the executable graph, `sense` holds a closed composition of code-owned perception primitives.
Unknown families are rejected. The checksum codec is `@artificer-toolkit/shared/canonicalJson`.

Publication validates graph bounds, cycles, ports, operation versions, UUID references, same-System
compatibility and transitive dependencies. That proves an invocation is structurally executable, not that
a live command will succeed.

Graph constraints: graphs are finite, bounded, acyclic and typed; node IDs are local structure; primitive
keys are code-owned while referenced definitions and domain items are UUID-backed; rule-to-rule
composition is an explicit validated reference; unknown operation versions, unbound ports, cross-System
references, cycles and incomplete branches reject publication.

Capability discovery derives entry points from actor sources, grants, equipment, effects, Campaign policy
and Scene facts, and an execution instance exists only when an entry point is invoked. An authored Effect
UUID is the stable identity of an effect-backed entry point. The shared boundary compiles the exact
authored Effect before the System adapter runs; the adapter may derive System policy facts from it but
cannot rewrite it. Creature discovery isolates each action: one whose mechanics cannot compile or bind is
listed unavailable with its reason while the Creature's other actions still work. There is no persistent
prepared-plan layer; a derived action list is never authority and every command repeats capability and
authorization checks.

## Execution, decisions, and receipts

An authorized command creates or resumes an aggregate-owned occurrence. A paused occurrence stores its
snapshot: the reachable graph, operation keys and versions, source identities and checksums,
frozen facts, issued requests, authority and redaction policy. Resume rejects stale authority, an
unexpected aggregate version, or a decision outside the stored contract. A continuation never leaves the
server and carries no seal (Q23, [ADR 0029 Amendment 1](../adr/0029-convex-backend-cutover.md#amendment-1-2026-10-17-unsealed-continuations)):
resume admits its graph exactly as frozen execution does (installed capability, matching contract
version, `validateCompiledRuleGraph`). A pending snapshot is
either `KERNEL_EVIDENCE` (the continuation plus a bounded server-only context) or `AGGREGATE_CHOICE`
(one closed tactical choice, no graph). An Encounter has at most one pending occurrence, and a retry
matching a stored receipt returns it before that gate.

A complete execution returns proposals. The owning authority applies them with the aggregate's expected
version, advances the occurrence and writes the receipt in one transaction; any failure leaves prior state
visible, and an exact retry returns the stored receipt without new randomness, current-definition reads or
double application. For live Encounter, movement and held Sheet play the owning transaction is the room's
SQLite commit; Convex receives fenced checkpoints
([ADR 0035](../adr/0035-room-authoritative-live-encounters.md),
[ADR 0029](../adr/0029-convex-backend-cutover.md#live-rules-execution-clarification--2026-09-24)).
Convex still owns the Builder commit, personal Sheet commands and Run creation.

Receipts retain committed results and evidence for retry and audit, never an executable graph. A resume
that advances or re-pauses writes a closed command-specific result holding only the actor-filtered summary
needed to replay that response. Character events caused by one occurrence use deterministic child command
UUIDs derived from the occurrence, root command, phase, ordinal and Character, so repeated phases never
reuse an idempotency key. Raw Kernel facts and traces are server-only; browsers receive recipient-safe
projections.

**Automation modes (ADR 0034).** There are two: Assisted and Manual. In Assisted, a step needing dice asks
the roller's `userProfiles.autoRollDice` preference: on records app-roll evidence immediately, off pauses
for entered dice. The roller is the actor whose roll it is; its assigned player's preference applies, else
its first granted controller's, else the GM's (`readEncounterAutoRollByActorId`). Lifecycle functions take
an `EncounterEvidenceMode` (`AUTO_ROLL | PROMPT | MANUAL`); answers arrive as `EncounterEvidenceAnswer`
and only `resolveEncounterD20Answer` and `resolveEncounterIntegerAnswer` turn one into faces.
**One d20 test settlement (ADR 0039 decision 2, current).** `encounterD20Settlement.ts` owns it: a
test freezes its roller facts with `freezeD20Context` (mode, contributors and their checksum, modifier,
added dice and floor when present); `settleEncounterD20Answer` settles an answer against that context
(faces, kept mode, added dice); `settleEncounterD20Test` resumes the test graph with the kept natural
and the added dice's total and, for a test that names them, verifies the System-named `rawDie`,
`addedTotal` and `total` output ports. Tests whose graph can pause again or is verified through its
trace (action phases, contests, target-bound effects) resume through the same function without
naming ports; nothing else resumes a d20 graph. `recordedD20Natural` reads the natural a stored
roll kept from its faces and keep, for a stage that replays or checks one. The same module owns an action's d20 policy
(`deriveEncounterActionD20Policy`, `nestedOutcomeD20Policy`) and the evidence sealed from it
(`buildEncounterActionD20Evidence`, `buildEncounterSaveD20Evidence`,
`requireEncounterSaveD20EvidenceTrace`). **One home each (QUALITY-10.1, current).** A d20 test graph
takes its d20 evidence node and added-dice node from `dnd5eD20Node` and `dnd5eD20TestNodes`
(`systems/dnd5e/d20AddedDiceGraph.ts`), and an attack or save test from `attackOrSaveTestDefinition`.
`d20EvidenceMatchesPins` is the one check that settled evidence still carries its frozen roll mode,
contributor checksum and modifier. `mergeCanonicalD20Contributors` is the one contributor merge: it
sorts canonically and keeps one copy of a contributor that two producers name. The `lint:ratchets` d20
ratchet ([CI validation](ci-validation.md)) fails on a d20 settled outside these modules;
`scripts/d20SettlementAllowlist.json` names those settlement modules, and its `handSettled` list of
modules that resume or keep a d20 face themselves is empty (QUALITY-10.T2) and stays empty. D20
evidence records both the chosen and the rules-derived roll mode, and pending summaries name the
contributors behind the derived mode (`encounterRollModeReasons`, labeled for display by
`rollModeReasons` in `packages/encounter-persistence`). **Typed contributor source (RELIABILITY-6.9,
current).** Every recorded d20 contributor (`D20Contributor`) carries a `source: { kind: ACTIVE_EFFECT
| CONDITION | AUTHORED | RULE, id, holderActorId }` beside its opaque `sourceId`, `grantId` and
`domainKey`; the checksum covers it. A reason label is a lookup by `rollModeSourceKey(source)`; no
consumer parses `sourceId` or `domainKey`. An active effect has one `sourceId`
(`createCharacterMechanicSourceKey`) and one typed source whichever holder, perception or relationship
path names it. Rules-owned contributors use kind `RULE`: the platform's own (facing, spell modifier,
reaction) take an id from `ROLL_MODE_RULE_SOURCE_IDS`, and a System's take the id of its roll-mode
`ruleContributors` (below).
**Roll-mode capability (RULES-2.T7, current).** A contributor's `influence` is an opaque System
vocabulary code. Neutral runtime resolves a d20's contributors to a roll mode and the face to keep
(`FIRST | HIGHER | LOWER`) through `rollModeCapabilityRegistry.resolveRollMode({ gameSystemId,
contributors })` (`rollModeCapabilityRegistry.ts`, installed in `platformPolicyModules.ts`), which fails
closed on a System with no roll-mode policy, an influence code the System does not define, and a
duplicate or non-UUID adapter identity. The D&D adapter (`systems/dnd5e/rollModePolicy.ts`) defines
`ADVANTAGE`/`DISADVANTAGE` and their cancellation; `systems/dnd5e` and `character/` code call
`resolveDnd5eRollMode` directly. **Kernel rule contributors (QUALITY-16.T2, current).** The Kernel
measures four situations, `RollModeRuleTrigger`: an attack beyond its normal range
(`BEYOND_NORMAL_RANGE`) or within its close range (`WITHIN_CLOSE_RANGE`), an attacker its target cannot
see (`ATTACKER_UNSEEN`) and a target its attacker cannot see (`TARGET_UNSEEN`). The adapter's
`ruleContributors` give each trigger the System's rules answer with a contributor `{ trigger, id, label,
influence }`, read through `rollModeCapabilityRegistry.ruleContributors(gameSystemId)`; registration
refuses a repeated trigger or id and an influence outside the System's `rollInfluence` vocabulary.
`encounterSystemRuleContributor` builds the recorded contributor (`sourceId` and `domainKey`
`rule:<id>`, source kind `RULE`), a trigger with no entry gives none, and
`labelEncounterRollModeReasons(gameSystemId, ...)` labels it with the entry's `label`. D&D's entries keep
the persisted ids `long-range`, `close-range`, `unseen-attacker` and `unseen-target`.
**System vocabulary (RULES-2.T9a, current).** Policy vocabulary is System code strings, not UUID rows:
the wire types a code as `systemCoreCodeSchema` (`schema/shared/systemCoreCode.ts`, shape
only), and the one seam that decides membership is `systemCoreCodeRegistry.requireCode(gameSystemId,
kind, code)` (`systemCoreCodeCapability.ts`, installed in `platformSystemCoreCodes.ts`; the D&D lists in
`systems/dnd5e/coreCodes.ts`). Lists today: `rollInfluence`, `rollMode` and `size` (RULES-2.T9f1),
each code with its display label. The `size` list runs smallest first and gives each size its square's
edge where one applies; neutral code reads a size's rank and space only through `sizeRank` and
`sizeSpaceFeet(gameSystemId, size)` (`systemSizes.ts`), and authoring draws size selects from the `sizes`
source. Every ingress that knows its `gameSystemId` (authoring, import, compile, command input,
settlement) validates through it; capability registries call it before an adapter sees a code. A
rule-execution d20 DTO carries `keep` beside its `rollMode`, and `keep` is derived once, by the
adapter's `keepFor` through `rollModeCapabilityRegistry.resolveRollMode` or `rollModeKeep`, when the
roll is made; runtime read sites verify a stored or supplied `{ rollMode, keep }` with `requireKeep` or by
re-resolving its contributors. The client never sends `keep`: `ENTER_DICE` carries `rollMode` and `rawFaces`
only, and `resolveEncounterD20Answer` derives `keep` from the mode at ingress and stores it on the
evidence. It refuses a `rollMode` outside the request's offered `rollModes` ("The roll mode ... is not
offered for this request.") and a face count that differs from the faces `keep` keeps ("The face count
must match the faces the roll mode keeps."). A pending d20 request (`D20_EVIDENCE`, and `CONTEST_CHECK` at
its top level) carries `rollModes`, the `{ code, label, keep }` entries of `rollModeCapabilityRegistry.
offeredRollModes(gameSystemId)` (the System's `rollMode` vocabulary plus the adapter's `keepFor`); the
web roll picker renders only those entries and keeps no mode table of its own. The D&D passive score (10 plus the modifier, ±5) is the adapter's `passiveScore`.
Authored roll influence (RULES-2.T9b) is one modifier kind pair: `ROLL_INFLUENCE` and `SUPPRESS_ROLL_INFLUENCE`,
each with `payload: { influence }` naming a `rollInfluence` code; follow-up saves, active rule effects, actor
relationships and the `ATTACK_ROLL_MODE` facet (`{ rollMode, negated? }`) carry codes the same way. The node maps
draw these selects from the `roll_influences` and `roll_modes` sources, which callers inject into
`createNodeRuntimeSourceReader` from the System's vocabulary, so authoring clears a code outside the list; runtime
membership is checked where `rollModeCapabilityRegistry` resolves the contributors. A grant's fold group key carries
its influence (`ATTACK_ROLL:ROLL_INFLUENCE|attackDomain=MELEE|influence=ADVANTAGE`), and a grant's listing polarity
follows the face the System keeps under its influence.
**Roll evidence (RULES-2.T9a2, current).** The shared dice evaluator takes the d20's `{ mode, label, keep }` from
`rollModeCapabilityRegistry.d20Roll`; evidence always carries `keep` and carries `mode`/`modeLabel` only for a
System-governed d20. Manual and Campaign roll input accept any System code, the character sheet and Campaign
detail DTOs offer the System's `rollModes`, and `D20_MODE_ADJUSTED` names its modes as `{ code, label }`.
**Transitional (until RULES-2.T9k):** the held d20's `rolledMode` and the sight-governed settlement still use the D&D mode codes.
**System capability registries (RULES-2.T11a–g, current).** Every System capability is one
`createSystemCapabilityRegistry(capability, adapters)` (`systemCapabilityRegistry.ts`) whose
`require(gameSystemId)` canonicalizes the UUID and fails closed on a System that does not provide the
capability; a duplicate or non-UUID adapter identity throws at install. `find(gameSystemId)` is for
optional capabilities only, where the rule is valid for a System without the capability (the Sheet's 0
hit point condition, D63); Encounter callers use `require`. The adapter interfaces live in
neutral files (`actionEconomyCapabilityRegistry`, `abilityScoreCapability`,
`creatureConditionCapability`, `initiativeFactAdapter`, `armorClassCapability`,
`d20TestDefinitionCapability`, `contestCheckCapability`, `optionalCombatPolicyCapability`,
`attackProfileCapability`, `modifierScopeCapability`), the D&D adapters in `systems/dnd5e/`, and
`platformPolicyModules.ts` installs them as `rollModeCapabilityRegistry`,
`combatPerceptionCapabilityRegistry`, `actionEconomyCapabilityRegistry`, `abilityScoreCapabilityRegistry` (modifier formula and abilities a
Creature form keeps; the web Creature detail, Encounter enemy stat block and Builder hit points read the
modifier through it), `characterProgressionCapabilityRegistry` (`characterProgressionCapability.ts`: hit die
size and average, the hit points a level adds, the proficiency bonus and `derivedStatisticAbilityCodes`, the
ability armor class, initiative and hit points add, which the character fact builders, the Sheet hit die
check, the Builder hit point step and Class detail read, RULES-2.T9e; it moved off the ability-score
adapter in RULES-2.T12b, so a System without Character statistics fails closed there) and `creatureConditionCapabilityRegistry` (0 hit point and exhaustion conditions) and
`characterActionCapabilityRegistry` (the Sheet's Character action discovery,
`discoverCharacterActionCapabilities`) and `armorClassCapabilityRegistry` (a Creature's loadout armor
class, which a Character's companions, the Convex Creature detail and the Encounter read, and the shield a
two-handed grip stows; ADR 0042 moved it here from the Encounter tier).
The Sheet reaches `platformPolicyModules`, so Encounter-only adapters install in
`platformEncounterPolicy.ts` instead (`initiativeCapabilityRegistry`, which also reads a declared
initiative's roll mode back from its graph facts for the roll card;
`d20TestDefinitionCapabilityRegistry` for the basic action check and death save graphs and their
added-dice facts, where a System without death saves omits `deathSaveDefinition`;
`contestCheckCapabilityRegistry` for the two-participant contest graph and its modifier fact keys;
`optionalCombatPolicyCapabilityRegistry` for Disarm, Overrun, Tumble and Cleaving, where a sealed
action or passage choice uses `require` and Cleaving uses `find`, since a System without optional combat offers no
Cleaving choice; `attackProfileCapabilityRegistry` for an attack's kind and modifier domain, the
traits a holder's grants or a Character's action give it, its critical rules and roll contributors,
the damage defenses it meets, the itemless restrictions a feature attack reduces and what its compiled
effect reads and spends, where a `MovementTarget`'s granted traits use `find` because a System without
attack profiles grants none; `modifierScopeCapabilityRegistry` for whether a grant-fold modifier applies
Character-wide, which movement passage and opportunity-attack immunity read, and whether a saving-throw
grant holds only while the saver sees the effect's source (`encounterActiveGrants`);
`characterRuleActionSystemAdapterRegistry` for compiling, binding and interpreting rule actions and
frozen active effects and the success immunity a passed ward leaves on its holder (`encounterWardImmunity`), where entry-point
compilation and perception use `find` because a System without it plays its entries manually;
`executionOutcomeCapabilityRegistry` for reading a committed execution's trace back: whether it cancels
the triggering event, imposes a roll mode on or subtracts a die from the triggering roll
(`triggeringRollSubtraction`, the die rolled, QUALITY-9.T1e2), adds speed to a move, or allows a teleport and how far; `encounterFeatureActionCapabilityRegistry` for feature action
discovery and effect binding (`encounterFeatureActionCapabilityDiscovery.ts`);
`legendaryActionEligibilityCapabilityRegistry` and `movementReactionEligibilityCapabilityRegistry`
for eligibility and the capability definitions it requires; `sceneGridPolicyCapabilityRegistry`, an
optional `find` capability through `resolveEncounterSceneGrid`, where a System without it plays on the
Scene's own grid). The five `platform*` files are the only composition roots: no other neutral
module installs an adapter, and a `systems/dnd5e` adapter never value-imports a platform file, so
`passiveMeleeRetaliationZone` takes the attack kind instead of reading the registry. A `MovementTarget`
carries its actor's `movementPassage` and `grantedAttackTraits`, resolved once through these
registries from the Run's `gameSystemId`. Sealing and currentness of a pending contest, the optional action selection contract
(`encounterOptionalCombatActionSelection.ts`) and the Scene's enemy-proximity and move-toward facts
are System-neutral (`encounterContestPendingContext.ts`). Encounter persistence rebuilds a stored
contest's graph through `contestCheckCapabilityRegistry` from the Run's `gameSystemId`. Installing them there keeps Encounter modules out of
the browser (ADR 0036 S6, `apps/web/src/lib/rulesRuntimeBoundary.test.ts`). Ability id↔code stays System vocabulary data (`system.abilities`).
Neutral modules reach System behaviour only through these registries; the `systems/*` import
allowlist (`scripts/systemsImportAllowlist.json`) only shrinks and, since RULES-2.T11e, also fences
Encounter persistence, the Worker, Convex and web; since RULES-2.T11g3 it lists no importer, so only
the composition roots reach `systems/*` (active grants read the action-economy capability's
`allowanceDefinitionIdByCountDomain`, which an active zero-count grant suppresses);
the composition roots above are exempt by name
([CI validation](ci-validation.md)). Since QUALITY-16.T1 neutral modules also never spell System
content (a `dnd5e` string or a System rule code; `scripts/systemLiteralAllowlist.json`, shrink-only):
Legendary discovery matches the eligibility adapter's `lifecycleDefinitionFamilyKey`, an Actor
relationship's conditions read the rule-action adapter's `actorRelationship` fact and operation keys,
a maintenance barring grant is the maintenance-link adapter's `barringDomain` (null when none), and the
idle-turn exemption reads the event vocabulary's `lifecycleEndCodes('IDLE_TURN')`, and the range and
sight contributors are the roll-mode adapter's `ruleContributors` (QUALITY-16.T2). The schema's own
System content (a System's modifier grant kinds, definition families and receipt bindings) is declared
under `packages/schema/src/systems/<id>/` and read by neutral schema modules through the installed
lists `systems/installedSystemSchemas.ts` and `systems/installedSystemDefinitionDocuments.ts`; the
rules-runtime System imports its persisted keys from there (QUALITY-16.T3, ADR 0042 amendment).
Each composition root builds its registries from one installed-Systems list per load tier (D195,
RULES-2.T12a), in `systems/installedGameSystems/`: `vocabulary` (`platformSystemCoreCodes`), `policy`
(`platformPolicyModules`), `character` (`platformCharacterPolicy`), `encounter`
(`platformEncounterPolicy`) and `runtime` (`platformRulesRuntime`). Each list file exports one list per
capability, and each System declares a tier as named exports, one per capability, checked against the
tier contract (`GameSystem<Tier>Tier`, declared by its root) by a type-only assertion in the list file
(ADR 0042). Registries are built under `/* @__PURE__ */`, so a bundle keeps only the adapters it calls.
A System leaves out a capability it lacks, so `require` fails closed and `find` skips it. The tiers nest as the loads do: policy loads vocabulary, character and
encounter each load policy but not each other, and runtime loads all five. `schemaBoundary.test.ts`
asserts that nesting from esbuild closures, so a heavier tier never leaks into a lighter one. The tracer
Vitest project (`tracer` in the root `vitest.config.ts`) aliases the vocabulary, policy, encounter and
runtime lists to ones under `src/__tests__/tracer/` that also install a test-only Fate-like System, which
never ships (ADR 0023). Its proofs (RULES-2.T12b) run an approach check through its own published graph on
the neutral d20 settlement, consume and end effects through its own event vocabulary (refusing D&D
lifecycle codes), break and save a maintained stunt through its maintenance link, and show that the
D&D-shaped capabilities it leaves out fail closed on `require` and are skipped by `find`. It provides the
System-generic `modifierScope` and `d20TestDefinition` capabilities (without a death save). The Convex
`convex-tracer` project (`apps/apis/vitest.config.ts`, files named `*.tracer.test.ts`) applies the same
aliases (`tracerTierAliases` in `scripts/vitestSource.mjs`) to the backend (AUTHORING-1.T2): the tracer is
imported beside the SRD and travels the real System list, summary, document and capability reads, empty
catalogue counts and reusable-definition create, draft, publish, get and list. Publication compiles its graph
against the tracer's own fact and operation contracts, so a D&D fact is refused, and a family the tracer
does not declare is refused at create. An Encounter actor policy may report no saving throws (`savingThrowDefinitions`
absent); when it reports them, reconciliation still requires one per ability score.
Attack-perception contributors are `rule:unseen-attacker`
("Unseen attacker", advantage) and `rule:unseen-target` ("Unseen target", disadvantage); see Combat Perception. A player's prompt never names a contributor from an actor hidden from
players (it reads "Unseen source"); known limit: a contributor from the roller's own policy is never
redacted. Manual mode records an idempotent receipt at an unchanged version without invoking the Kernel or
applying state and carries no rules cue (ADR 0034). **One card per action (ENCOUNTER-7, D229 step 4, current).** Every
Encounter rule die gets one roll record, and an action's TABLE records share one chat card per author,
written once at the end of the commit and never appended to: `collectRuleRollCard` gathers an action's
d20s and damage totals and a Legendary Action's (`recordActionRollCards`, `recordIncomingGateRollCards`)
into a `TableRollCardBatch`, and `postTableRollCards` posts each author's list under the first roll's id
as the nonce, so a retried commit rebuilds the same card. An area cast is one action. A private roll never
joins the batch. A standalone roll (`recordRuleRollCard`: a Sheet or GM roll, each Recharge d6 with source
kind `RECHARGE`) is a one-roll card, as are the
turn-start death save and, under `DECLARED_ACTION_ROLL`, each declared actor's initiative die (ENCOUNTER-9,
the same `INITIATIVE` card `ROLL_ACTOR_INITIATIVE` posts, both built by the one `initiativeRollRecord`,
written by `persistEncounterInitiativeRollCards` in the terminal turn commit from the settled
`root.initiative` evidence; a flat score and tie-resolution dice post none, and a result of more than two
dice or a die that is not a logged `1dN` throws. **Declared advantage and disadvantage (ENCOUNTER-10,
current):** the declared graph's `d20-extra` node (`evidence.optional-integer-range`, which asks for its
die only while the `initiative.extra-d20` fact is true) and its `number.keep-one-of-two` node roll two
d20s and keep the first, higher or lower face the `initiative.keep` fact names (the D&D roll-mode policy
maps the resolved mode to it); the card replays both faces under
that mode, so it matches the GM-rolled card. A tie resolver pinned to the same graph rolls its attempts
the same way.) A die settled by a `SYSTEM_ROLL` answer already has its
"Rolled by the app" attempt card, so the commit skips it; an auto-rolled or entered die (including one
entered after an app roll) is carded at commit. `readAppCardedDice`
(`packages/encounter-persistence/src/appCardedDice.ts`) decides this
from journaled answers, never from die values: each `SYSTEM_ROLL` answer (an action's `ACTION_EVIDENCE`
receipts, a turn root's `resolutionCommands`, `LEGENDARY_SYSTEM_ROLL` for Legendary windows,
`INITIATIVE_SYSTEM_ROLL` for declared initiative) is joined to
its latest attempt and covers at most one settled die of the same request and value.
Known limit: an app-rolled single-die damage request also gets a commit total card.
Actions in a Manual Encounter are refused with the
`ASSISTED_ONLY` domain rejection.

**Active effects and maintained state.** Current active effects are state, not occurrences. Each stores an
immutable definition (origin, one frozen `SINGLE_GRAPH`, adapter facts, recurrence, perception
contributions, and an aggregate-state `stateContributions` list that is empty for an effect that only ticks)
and a mutable lifecycle (remaining ticks). The definition has one schema version, `schemaVersion 2`
(current, RULES-2.T16): version 1, an effect with no `stateContributions`, was deleted outright rather than kept for
compatibility (pre-launch, no live rows), and every producer, fixture and seed writes version 2. A change to the stored
definition shape adds the next version and migrates its producers in the same change. The pure executor
(`targetBoundActiveRuleEffectExecutor`) executes the frozen graph without current-definition lookup and
returns a lifecycle `UPDATE` or `EXPIRE` proposal for the owner to apply. Maintained-effect state
(Concentration) is generic persistence keyed by a System maintenance-definition identity; the System
decides whether a mechanic uses it. Storage layout and limits are in [persistence](persistence.md).

**Concentration capacity (current, SPELLS-12.T1).** A holder keeps a _set_ of maintained states per
maintenance definition, up to `concentrationCapacity` (dnd5e `characterPolicy`: 1 plus the
`CONCENTRATION_CAPACITY` `BONUS` modifiers that apply; a Creature holds 1). `chooseReplacedMaintainedState`
(in `encounterActionMaintenance.ts`) decides what a new maintained effect replaces: below capacity nothing
(the receipt's `maintainedEffectTransitionDto.priorState` is null); at capacity with one held, that state;
with several held, the state the command's `endedMaintainedStateId` names, or else
`MaintainedReplacementRequiredError`, which the Worker answers as a `MAINTAINED_REPLACEMENT_REQUIRED`
domain rejection carrying the held states (`heldStates`, with the label of what each keeps alive) so the
caster chooses before the spell takes effect. Persistence reads the prior from the receipt by id.
Carried grants (D99) are one more Concentration of the caster's: they end when the new one replaces a
state or leaves no room beside them (`held + 1 >= capacity`), and the receipt's `endedCarriedGrants` is the
one list persistence settles.

**Per-cast capacity (current, SPELLS-12.T2a).** A `CONCENTRATION_CAPACITY` `BONUS` carrying `deferredRequirements`
is not in the stat; the policy lists it in `gatedConcentrationCapacity` (by `acceptedModifierIndex`). For one cast,
the System adapter's `concentrationCapacityForCast` adds each gated bonus whose requirement groups hold for the new
spell _and_ every held spell, so the holder keeps another Concentration only for a cast the item allows.
`SPELL_LEVEL` here is the cast level (`preparedSpellCastLevel`); a held spell is checked by level alone, read from
the maintained-state descriptor's optional `spellLevel` (absent when no spell cast started the state, which never
satisfies a level requirement). A Creature stays at 1.

**Capacity with limited uses (current, SPELLS-12.T2b).** A `CONCENTRATION_CAPACITY` `BONUS` whose domain names a
`usesChargeId` (the item's or feature's authored charge, so its recovery is the existing `resetKind`) is also listed in
`gatedConcentrationCapacity`, with its `chargeId`, and is left out of the stat. `concentrationCapacityForCast` counts
it only when the holder already keeps the capacity everything else gives and `affordablePoolFor` finds a resolved pool
with a use left: the result's `use` names that pool. The Worker then settles the spend through the cast's one
`resourceConsumption` slot (`settledCharacterActionSpend`, as the on-hit pool rider does), so a cast that already
spends a pool or a slot-modifier, and the on-hit rider beside it, never take the room: that cast replaces as before.
The holder may instead name a held state to end (`endedMaintainedStateId`), which spends nothing. Casts the
Worker does not settle (`allowCapacityUses` unset: area, reaction and movement paths) never spend a use, so they
replace. Automation `MANUAL` checks the pool but writes no spend.

**Concentration saves per spell (current, SPELLS-12.T3a, D95).** Damage owes a holder one Concentration
save for each state it holds, per damage source. `planDamageSaveChain` (`encounterDamageSaveChain.ts`, the
one planner for every damage root, QUALITY-14.T2) emits one bound chain entry per held state; each carries `maintainedStateId` and `castAt` (the state's `createdAt`), and the chain orders them by damage
ordinal, save source, then `castAt`, then state id (`compareDamageSaveApplications`), so a holder's saves
run in casting order. The pending context pins the answered state's `createdAt`, persistence re-derives
`remaining` from every held state and checksums it against the context, and a failed save ends only its own
state, its dependents and the later entries bound to it. `concentrationOccurrenceId` names the state, so
two saves for one damage get distinct child occurrences. Incapacitation or defeat (D95) ends every state
the holder keeps, each as its own `CONCENTRATION_END`, with no save.

**Movement Concentration per spell (current, SPELLS-12.T3b, D95).** The movement chain saves once per held
state too. `readNativeLiveMovementConcentrationStates` and `projectedHeldStates` give every held state, stored
and projected, in casting order; the projection's slots are keyed per state (`movementSlotKey(actor,
definition, stateId)`), so a failed save ends only its own state and a later contact sees the others. Each
bound save carries `maintainedStateId` and `castAt`, and the movement result carries `concentrationEnds` (an
array, one `CONCENTRATION_END` per state, persisted and checksummed with its contact children) beside
`concentrationChecks`. Incapacitation or defeat ends every held state with no save (D95). The movement
chain plans through the same `planDamageSaveChain` as an action (current, QUALITY-14.T2): the zone's source
is the damager and every actor's disposition is passed, so the System's maintenance hook gates a check
exactly as for action damage.

**Movement repeat saves (current, QUALITY-14.T2c, D167).** A contact's damage also owes the effect repeat
saves its holder's effects offer on damage, like action damage: the movement chain passes every target's
effects as `effectSaves.holders`, so `planDamageSaveChain` orders Concentration checks and repeat saves
in one chain, with the Run's massive-damage rule as `massiveRule` (see below). `prepareEncounterMovementConcentration`
settles a repeat save with the effect's own frozen save (the same `effectRepeatSaveExecutionInput`,
`createEffectRepeatSaveContext` and `evaluateEffectRepeatSaveEvidence` as `settleEffectRepeatSave`); a made
save releases the effect in the cumulative projection (`projectRelease`, `projectEncounterMovementEffectRelease`),
so later saves and contacts observe it gone. The contact execution retains each save as `repeatSaves` beside
`concentrationChecks` (`movementRepeatSaveExecutionDtoSchema`: the result, `release` with the Character
versions a made save advanced, and `ownerTransitions`); `movementDamageSaveChildren` reads both lists back in
chain order. A manual roll pauses the move on the `REPEAT_SAVE_EVIDENCE` phase (`movementPendingDamageSave`
reads either save phase). A holder with no Concentration interrupts the move too
(`determineConcentrationActorIds` selects a holder with an effect that answers damage, `answersDamage`, or a
passive damage grant, `passiveDamageGrantsOf`, since the contact settles its damage ends and grants; D220). Each save settles as a `REPEAT_SAVE` movement
settlement through `persistLiveMovementRepeatSave`, which reads the committed effect row at its pinned
version, requires it to offer a repeat save for damage from this contact's zone source and type
(`damagedHitRepeatTrigger`), and releases a made save through `releaseEffectRepeatSave`. Movement saves
carry no source label, no D168 window and no spent dice.

**Movement massive-damage saves (current, QUALITY-14.T2d).** A contact's damage owes the massive-damage
save (ATTACK-16) under the Run's pinned rule like action damage: the movement chain passes
`encounterMassiveDamageRule(state)` to `planDamageSaveChain`, so the same per-application threshold (each
contact measured alone, none for a holder the damage defeated) decides it. `prepareEncounterMovementConcentration`
settles it with the action path's pieces (`createMassiveDamageSaveContext`, `evaluateMassiveDamageSaveEvidence`,
`completeMassiveDamageSaveResult`); a manual roll pauses the move on the `MASSIVE_DAMAGE_SAVE_EVIDENCE` phase.
The contact retains each save as `massiveDamageSaves` (`movementMassiveDamageSaveExecutionDtoSchema`; no
release and no owner transitions, since the save changes no Run state), read back in chain order by
`movementDamageSaveChildren`. With the rule on, every damaged actor may owe a save, so the room interrupts
the move for each (`determineConcentrationActorIds`). Each save settles as a `MASSIVE_DAMAGE_SAVE` movement
settlement through `persistLiveMovementMassiveDamageSave`, which requires the save's scope (non-MANUAL Run,
the pinned rule's definition and checksum, the source command, the child id under the move's occurrence),
an unchanged target, the save owed by its damage (`bindEncounterDamageSaveChain`, against the contact's one raise
the settlement re-ran) and no existing child
occurrence, then records it like the action path's child.

**Movement damage ends (current, QUALITY-14.T2e2d2, D220).** The damage a move's zones deal ends the effects the
damaged creatures hold until damaged (`DAMAGE_TAKEN` end triggers), like action damage, at the contact that
dealt it. Each contact has one holder and raises `DAMAGED(AFTER)` once for it: `movementContactDamageEnds`
(`encounterSpatialDamageEnds.ts`) reads that contact's applications and the holder's current effects (the
zone's source the damager) through `targetEndedEffects`. `prepareEncounterMovementConcentration` settles what
the raise ends and gives before the contact's D95 ends and its save chain: each end is retained as a
`damageEnds` child of the contact execution (`movementDamageEndDtoSchema`: the effect, its holder, the
`release` with the Character versions it advanced, and `ownerTransitions`) and released in the cumulative
projection, so the contact's saves, and every later contact, observe it gone; the save chain's holder
discovery is that raise's `repeatSaveEffects`, less what it ended. The same raise passes the holder's passive
damage triggers (`passiveDamageGrantsOf`, ordinal `MOVEMENT_DAMAGE`, rooted in the move's own command) as the
turn zone, melee retaliation and the action ends stage do: the grants it owes, over the holder's effects before the ends (QUALITY-14.T2e2e), are
`damageGrants` children carrying the record `incomingDamageGrantRecords` builds; a grant the holder already
holds from an earlier contact of the move is not owed again. The room maps each child to a `DAMAGE_END` or
`DAMAGE_GRANT` settlement right after the contact's `SPATIAL` step and before its D95 ends and saves
(persistence queues them from the contact's children, `retainedContactChildren`, and refuses another order: 'Movement damage ends and grants settle before their
contact’s saves.'). Persistence re-derives the contact's one raise with the same function from the holder's
current rows before its first damage step (`raiseLiveMovementContactDamage`, QUALITY-14.T2e2e), so the room and the
commit each raise it once per contact. `persistLiveMovementDamageEnd` requires the step's effect among the ends it raised, and ends it through the escape end path
(the row, the conditions only it held, the temporary hit points whose source it was, maintenance owners);
`persistLiveMovementDamageGrant` refuses a grant that raise does not owe ('Movement
damage grant is not owed.') and creates it through `createIncomingDamageGrants`. The TERMINAL outcome carries
only `AREA_DEPARTURE` and `MOVE_END` releases. A spatial contact carries the
target's temporary hit point source (`SpatialTargetState.temporarySourceEffectId`), so its published
transition matches the mechanics batch for a holder whose pool an effect gave. An effect the move itself placed never ends on the
move's own damage. The terminal releases (`areaDepartures`, `moveEnds`) read the targets as the contacts
left them: the continuation (`prepareEncounterMovementContinuation` and the action and passage responses)
returns those `targets`, and the room's `nativeMovementSettlementInputs` derives each release's ended effect
and conditions from them, never from the facts captured before the move, so an effect a contact's damage or
a made repeat save already ended is not released twice. A move left PENDING at a save has already committed
the ends and grants of the contacts before it.

**Authored Concentration save predicates (current, SPELLS-12.T3b, RULES-9.T8).** A save modifier meant only for
keeping Concentration (War Caster) is an ordinary roll-influence or bonus grant restricted by the
`CONCENTRATION_SAVE` predicate ("Concentration Save"); it names no rule record. Two more predicates narrow it by the save being
rolled. `HOLDER_CONCENTRATION_COUNT` (`min`, `max?`) counts the
Concentrations the holder keeps, the one saved for included; one predicate serves the holder-state grants and the save. `CONCENTRATION_DAMAGE_OVER` (`over`, `perSpellLevel`) holds when the
damage exceeds `over + perSpellLevel x` the level of the spell saved for (`descriptor.spellLevel`; it fails
closed when no spell cast the state), so "10 + the spell's level" is data, not code. All three are deferred like a spell
condition: the Character-wide save leaves such a grant out, and `saveFacts` adds the ones that apply to this roll
(`withConcentrationSaveGrants`, `Dnd5eModifierTarget.concentrationSave`) to the Constitution save the holder rolls from, so what its
conditions do to that save (Exhaustion) stays. The roll only adds to that save and never takes a grant out of
it, so `CONCENTRATION_SAVE` with Must Not Match has nowhere to apply and `modifierGrantDtoSchema` refuses it; the
other two accept both constraints. A Creature's save reads no such grant. The facts reach it
as `heldCount` on `createNativeConcentrationContext`, from both the non-movement and the movement chain. A save
against massive damage is not authorable: the System rolls the holder's ordinary save for it.

## Assisted soft enforcement and GM undo (current, ADR 0034 decision 2)

`RESOLVE_ACTION` evaluates its overridable checks once, in the room planner (`nativeEncounterRules`),
through `encounterActionRuleWarnings`:

- `prepareEncounterActionMechanics({ overridable: true })` reports `SOURCE_NOT_EQUIPPED` and
  `RESOURCE_UNAVAILABLE` instead of refusing;
- `evaluateEncounterActionEconomy` reports `ACTION_ECONOMY_UNAVAILABLE`;
- `evaluateEncounterActionTargetPolicy` reports `TARGET_OUT_OF_RANGE` (or `TARGET_RANGE_UNCHECKED`
  without both tokens), `TARGET_DISPOSITION` and `TARGET_DEFEATED`. Disposition compares the GM-set
  dispositions through `encounterActorRelationship` (neutral is neutral to everyone, equal dispositions
  are allied, friendly and hostile are hostile). It is the one source of hostility: movement reaction
  eligibility and passage blockers use it, and Run state stores no side relationships. Actor sides remain
  only for initiative grouping, reorder, reinforcement and removal.

**Owned actors and initiative (D190a).** An actor with an `owner` is out of the initiative cohort and acts on its
owner's turn. `rollsInitiative` and `takesInitiativeTurns` (`encounterInitiativeCursor.ts`) are the rules: staging and
the roll cohort read the first (who rolls), `validateInitiativeCursor` and settlement read the second (who holds a place),
and the projection's `stableActors` orders the unowned actors by initiative, then puts each owned actor right after its
owner, with no extra read.

**Summon turn timing (D200, amends D190a; current: authoring and the owner link only).** A `SUMMON` manifest may
author `turnTiming`: `OWNER_TURN` (the default; absence means it), `AFTER_OWNER` or `OWN_INITIATIVE`. The compiler
carries the two non-default values on `summonPlacement.turnTiming`, `buildEncounterSummon` stores them on the actor's
`owner` link. Only `OWN_INITIATIVE` rolls; both non-default values hold a place (`takesInitiativeTurns`). An owner-turn
summon is unchanged, and the owner stays its command actor. Current (SPELLS-35.T4): an `AFTER_OWNER` summon is seated
behind its owner, with the owner's score and side, in every settled round by `anchorOwnedActors`
(`encounterInitiativeStaging.ts`, run by `planEncounterTurnInitiative` after the roll) and at cast time by the
anchored reinforcement insert, so it keeps that place across rounds. Target: the owner's player running the turn and the
prompt belong to SPELLS-35.T5 to T7.
Ending an `OWN_INITIATIVE` summon (SPELLS-35.T3b) removes its initiative place and records the round's state; see the Encounter persistence guide's summon removal. `summonEndAdvanceCommandId` (`encounterSystemTrigger.ts`) keys the system `ADVANCE_TURN` that ends the turn of one whose carrier ended while it acted.

**Group summons (D200, SPELLS-35.T7; current).** A multi-creature Conjure (Conjure Animals, Conjure Minor Elementals,
Conjure Woodland Beings) authors one `SUMMON` form per System Creature of the offered type with a challenge rating of 2
or lower. A form's `maxTargets` is how many of it one cast conjures at the lowest slot (1 for challenge rating 2, 2 for 1,
4 for 1/2, 8 for 1/4 or lower), compiled onto `summonPlacement.forms[].maxTargets` (1 to `MAX_GROUP_COUNT`, 32).
The caster picks `count` with the form (`summonPicksShape`); `summonFormPick` refuses a count on a form with
`maxTargets` 1 or above its maximum, and `summonPickOptions` offers `maxCount` only on a form conjured in groups. The
cast creates one actor and one token, so the group has one initiative entry and one shared turn
(`turnTiming: OWN_INITIATIVE`). `buildEncounterSummon` stores the count on `owner.count` (`encounterActorOwnerDtoSchema`,
absent for a single creature); the Sheet records it on the summon's `form.count`. The group's Attack action holds one
attack per creature: `applyEncounterAttackActionTransition` multiplies the actor's attacks per Attack action by
`owner.count` and chunks them into slots of at most `MAX_ATTACK_SLOT_COUNT`, in that one place, so the Worker and
Convex read the same total. The GM sets the count after the cast with `UPDATE_ACTOR.groupCount` (1 to 32, either
direction, so an upcast raises it); only an actor that has a count takes it. That edit is a GM edit and is not
undoable; undoing an attack returns its slot and leaves the count alone. The token shows a `GROUP` status badge
("N creatures") read from the actor's `owner.count`. A group at 0 is the existing token removal, not a count.
The group's hit point pool is one creature's hit points times its count: `buildEncounterSummon` and the Sheet's
`buildSheetSpellSummon` both size it with `groupHitPointPool` (8 wolves of 11 hit points start at 88), so the Run actor and
the Sheet's record of the summon agree. The token leaves at 0 through the existing summon removal; one hit does not
remove it, and area damage hits the pool once. `UPDATE_ACTOR.groupCount` goes through `groupCountChange`: lowering
leaves hit points alone (the GM lowers it after damage already took them), and raising adds one creature's hit points
(read from its snapshot, since the maximum no longer divides by the count once lowered) per added creature to both current and maximum. The count never changes by itself.
Known limit: an upcast does not raise the picked count by itself, and the cast offers no count above a form's
lowest-slot maximum; the GM raises it. Separate tokens per creature are a future enhancement.

**Targeting yourself (D99).** A user may target itself unless the action says otherwise: the policy raises
`TARGET_DISPOSITION` for a self target only when the target disposition is hostile, the action makes an
attack roll (`makesAttackRoll`, a required policy input) or the authored single-target `self` field is `WARN`
("another creature"). `self` is one authored field with three values: `ALLOWED` (the default), `WARN` (the
overridable warning above; SRD Bardic Inspiration, Healing Touch, Modify Memory and Protection) and `REFUSED`
(Help and First Aid: the policy refuses a self target outright as `UNSUPPORTED_TARGET`, not acknowledgeable). The
action choice DTO's `target` is the authored targeting, not a derived flag: `{ kind: 'SELF' }` for a `SELF`
selection (Dash, Dodge; no picker, resolves on the actor), `{ kind: 'ACTOR', self }` for a creature-choosing
selection (the schema's `ALLOWED | WARN | REFUSED`, `ALLOWED` where the selection has no `self` field) and
`{ kind: 'POINT', area }`. A client always asks for the creature of an `ACTOR` target; it lists the user unless
`self` is `REFUSED`, and the server keeps the `WARN` warning.

**Rule usage storage.** "Nothing used" has one stored form: no key. `withEncounterRuleUsageUsed` drops the
definition's entry for a usage of 0 and drops an empty `ruleUsage`, so a turn refresh, a spend and an undo
store the same row.

An authored basic action follows the same rule through `RESOLVE_ACTION`, with `encounterActionEconomyWarnings` and `TARGET_DISPOSITION`.
Action choices carry the warnings that already apply before a target is chosen.

### Attack action, Multiattack and Extra Attack (current, D93)

An Assisted weapon or unarmed attack made with one Action is part of the actor's Attack action
(`isAttackActionAttack`, owned by the System's action-economy adapter; spell attacks are not).
`evaluateEncounterAttackAction` wraps the Action evaluation: the first such attack of a turn spends the
Action and opens the Attack action, stored at actor `resources.attackAction` with the turn sequence, its
slot `alternatives` and the attacks made (each with its Feature, target ids, target size and, once
settled, whether it hit). The next attacks of that turn fill it without spending an Action or warning.
The alternatives are the implicit one slot of `ANY_ATTACK` times the dnd5e policy output
`attacksPerAttackAction` (value domain `ATTACKS_PER_ATTACK_ACTION`, SET_VALUE only, highest source wins,
base 1; every class Extra Attack and Thirsting Blade is a grant of it), plus every alternative a
Creature's Features author as `attackSlots` (`packages/schema/src/features/attackSlots.ts`, authored in the Creature editor from the Creature-only `attackSlots` group of `CREATURE_FEATURE_NODE_MAP`, ATTACK-11.3): slots with a
`count`, `fillers` (a Feature or `ANY_ATTACK`), `optional`, `comesFirst` and one generic `condition`
(`EARLIER_SLOTS_HIT_SAME_TARGET`, `TARGET_SIZE_AT_MOST`; an unknown size passes). A Feature that fills a
slot is tracked in the Attack action; a swap ("instead of its bite") is a further alternative. An active
`ATTACKS_PER_ATTACK_ACTION` cap limits the attacks of any alternative. `evaluateAttackSlots`
(`encounterAttackSlots.ts`) decides in order whether the attacks so far still fit an alternative and
whether a required slot is left (`incomplete`). The action drawer drops a slot-filling action that fits
no alternative while the open Attack action is incomplete (`blocked`) and a Recharge filler with no
charge left; nothing names a Creature. An attack that does not fit (full, stale turn) spends a new
Action, warns when none is left, and opens a new Attack action. Settlement finalizes the transition with
the attack's `hit` (`settleEncounterAttackActionHit`) before it is committed and receipted. Settlement commits the `attackActionTransition` `{ before, after }` in the
action's mechanics batch with the same compare-and-set as the allowance; `REVERT_LAST_ACTION` restores
`before` only while the actor still holds `after`, else it refuses with `REVERT_UNAVAILABLE`. Action
choices report `attackSlot` per action and the actor's `openAttackAction` (`made`, `total`, `complete`:
no required slot left, so every offer with an `attackSlot` is optional). A slot filler is tracked and
blocked only when it spends the Action (`spendsAttackAction` on the adapter); the same Feature used as a
Bonus Action, Reaction or Legendary Action is unaffected by the open Attack action. The drawer's "Done
attacking" is client-only: it collapses the remaining-slots panel and drops the preselection while the
server keeps the action open until the turn ends. A filler attack spends nothing
but still honors suppression: `isActionEconomySuppressed` reuses the allowance capability resolution of
`evaluateEncounterActionEconomy`, and an actor that can't act (Incapacitated, a suppressing effect) gets
the overridable `ACTION_ECONOMY_UNAVAILABLE` warning and no `attackSlot`; a spent Action is not
suppression. Manual mode tracks nothing.
Every SRD Multiattack authors its slots as data (D93); the stat-block audit (`creatureStatBlockAudit.ts`) fails a Multiattack with none.

**Creature limited uses (current, D244, RULES-7.2).** A limited use is spent when it is activated. The engine spends
only what the record authors: each action Effect of a Feature with `charges` carries
`invocation.resourceUse: { chargeId, cost }` naming that Feature's own charge (`featureResourceUse`), and an
Effect without one spends nothing. So one use is one Effect: alternatives of one Feature (a dragon's two Breath
Weapons) each spend from the shared charge, and an option that runs another action states its cost on the
`actionReference` instead. `auditCreatureLimitedUses` (`packages/source-data/src/srd/audit.ts`) fails any charged
Feature with an action Effect, its own or an option's, that does not spend that charge, and any option of a
charged Feature that neither names an `actionReference` nor has an action Effect spending that charge (RULES-7);
it holds no exception list. An option the GM runs from its book text (a dragon's Detect, the Mummy Lord's
Blinding Dust) is a free action whose one outcome is a GM ruling carrying that text, built by
`legendaryRulingOption` (`packages/source-data/src/srd/creatures/shared.ts`), so the window offers it and taking
it spends its cost. A Feature with charges and no action Effect and no options (Legendary Resistance, Relentless)
is spent by its own mechanism or by the GM. What gives a use back is the charge's reset (D245): a Recharge Feature's
charge resets on `RECHARGE_ROLL` and states `rechargeMinimumRoll` (2 to 6), so the turn-start d6 restores it on
that roll or higher; a pool that resets on `TURN_START` (a legendary action pool) is restored in full when its
owner's turn starts. Both resets work the same way for a Character in an Encounter (RULES-9.T9): the candidate
names a Character pool (`poolId`, `chargeId`) where a Creature's names its Feature, discovery and the roll run
through the same code (`discoverEncounterRechargeCandidates`, `stageTurnStartChargeResets`), over every pool of
the Character's rule evaluation (features, options, feats, items, companion features and spell uses), and the
turn commit writes the restored uses to the Character's own usage (`persistEncounterCharacterTurnResets`, an
`applyMechanics` batch of `characterResourceRestores`). The Character's player
rolls under their own auto-roll setting and the GM may answer; the roll's card is named after the pool as the
Sheet lists it (the candidate's `label`, read through the Worker's pool reader). A Character's uses are held on
its Sheet, which can change while the turn start waits on a roll, so the turn never fails on that: a resumed turn
keeps the rolls it offered and the resets it staged for a Character instead of discovering them again, and the
commit restores each pool from its current value (a pool already full is left alone; one spent further is
refilled). A pool that is gone, or whose charge, reset kind or roll no longer matches the plan, is not written,
and the next turn plans against the pool as it then is. Outside an Encounter, and in a manual one, the
uses are restored by hand on the Sheet; no rest restores them. A printed
N/Day Feature charge resets on `LONG_REST` (SRD: a monster finishes a long rest to regain X/Day uses), so the GM's
Creature long rest restores it; the GM restores anything else by hand. A Creature's X/day innate spell pool is a
spell-grant charge authored `DAILY`. No Campaign clock reaches a Creature, so `planCreatureRest` gives every
`DAILY` use back on a Creature long rest, and on no short rest.

The command proceeds only when `acknowledgedWarnings` (part of its fingerprint) covers every current
code; otherwise it is refused with `RULE_WARNINGS`. An override spends only what remains and
`consumeEncounterActionEconomy({ overridden: true })` lets the allowance exceed its maximum. Accepted
warnings are stored as `ruleOverrides` and badged on the timeline. Authorization, versions, the current
actor, Manual mode and completed Encounters are hard checks, never warnings. Reactions, Legendary
Actions, Disarm and movement call preparation with `overridable: false` and keep refusing.

`REVERT_LAST_ACTION` (GM-only) undoes the Run's last `RESOLVE_ACTION` and its committed child receipts,
inverting only recorded before-states (hit points, conditions, resource usage, a stowed shield, a used-up single-use item (given back by lowering its `itemUsage`), item corrosion, of the target's worn item or (`subject` ATTACKER_WEAPON, on an `INCOMING_WEAPON_HIT` passive) of the weapon that hit, carried by `targetItemDegradation` or `sourceItemDegradation` (`CharacterInverse.degradation`, restoring the `itemDegradation` penalty and any destroyed-item `itemUsage`), charges,
the action allowance, created effects and maintained states). It refuses, naming the kind, removed
conditions, replaced maintained effects, lost Concentration, Cleaving damage to a Character, Disarm and
other contested actions (a contested `ESCAPE` too); a second undo is refused. Its implementation is
`packages/encounter-persistence/src/actionRevert.ts`.

### Point-area actions (current, D103)

A POINT-target action over an area-contents plan opens one pending `ENCOUNTER_AREA_ACTION`
(`AGGREGATE_CHOICE`) occurrence. `catchEncounterAreaActorIds` picks the actors with a token overlapping the
area, once each, and `encounterAreaCaughtChecksum` seals the Scene version, the area and those creatures.
Each caught creature carries its own sealed single-target save under
`encounterAreaTargetOccurrenceId(area, actor)`; `prepareEncounterAreaTests` opens them all without rolling
damage and `answerEncounterAreaTest` answers one whatever the others have done. `removeEncounterAreaTarget`
(the GM's removal, SPELLS-7.1) refuses a creature that has answered and seals the caught set again.
An area's maintained state is bound to the area's occurrence, while each creature's effect is bound to its
own save occurrence. `requireTurnMaintainedStates` therefore accepts either, derived for the creature whose
turn it is.

The failed-save choice on an area save is per creature and interstitial, for Creatures and Characters alike.
After a failed save `afterTest` asks the creature's `discoverFailedSaveChoice`, and
`offerEncounterAreaFailedSaveChoice` seals the offer against the failed execution, the creature's facts, its
d20 policy and the offered sources. `decideEncounterAreaFailedSaveChoice` re-checks them before it records
`USE`, `DECLINE` or `UNAVAILABLE`; the use is only proposed there and is spent by the area's commit.
One creature can save more than once in an area: caught by it, then struck by a creature it pushed. Offers and
audits are therefore keyed by the save's own occurrence. Offers are answered in the order they were made, and
each offer, decision and commit counts the uses the creature's earlier saves took (`earlierAreaFailedSaveUses`).

`settleEncounterAreaAction` runs only when every save is answered and every offer decided. It rolls damage
once through a frozen roll tape (the first creature that needs die n rolls it, later ones replay it, and a
different die is refused), then continues each creature's own plan, so resistance, immunity and
vulnerability stay per creature. The persistence side commits one root `AGGREGATE_CHOICE_COMPLETE` that
holds the source spend once and one mechanics-batch child per kept creature
(`packages/encounter-persistence/src/areaCommitPersistence.ts`); `REVERT_LAST_ACTION` reverts the children in
reverse, then the root. An outcome that leaves a condition, a lasting or recurring effect or a maintained
effect is refused whole until SPELLS-19.

Each action choice carries `target`: `{ kind: 'ACTOR' }`, `{ kind: 'POINT', area }` (the authored radius or
cube edge), `{ kind: 'DIRECTED', area }` (the authored cone length, line length and width, or the edge of a
cube that extends from the caster) or `{ kind: 'CASTER_CENTERED', area: { kind: 'RADIUS', radius } }` (a Self
sphere, cylinder or circle: no aim), built by `encounterActionChoiceTarget`. An action that places a zone (current,
D154, SPELLS-4.T1b) takes the target of its zone, from `encounterZoneChoiceTarget`: `POINT` or `CASTER_CENTERED`,
`{ kind: 'WALL', area: { maxLength, thickness } }` for an authored WALL shape (the client picks two ends; the
thickness is centered on the segment, stored as a polygon) or `{ kind: 'RING', area: { maxOuterRadius, thickness } }`
for a hollow round zone (the client picks the center and the outer radius; inner = outer − thickness). A cast-time
pick between zones is `{ kind: 'ZONE_OPTIONS', options: [{ id, label, target }] }`: the client picks an option, then
aims it as that option's target asks. `evaluateEncounterZoneTarget` refuses a target of another kind
(`UNSUPPORTED_AREA`), a wall or ring over its authored maximum (`AREA_TOO_LARGE`) and a wall of no length or a
ring no wider than its thickness (`AREA_TOO_SMALL`). A policy this path cannot resolve
(a dome, a wall that places no zone, or a cone or line whose range is not Self) stays an actor choice and is refused when resolved. The web converts the area to Scene coordinates with
`pointAreaInSceneCoordinates`, `directedAreaInSceneCoordinates` or `wallAreaBoundsInSceneCoordinates`
(`shared/vtt`), the same functions `compileEncounterPointArea`, `evaluateEncounterDirectedAreaTarget` and
`evaluateEncounterZoneTarget` use, to preview it and list the tokens the viewer sees inside; a wall or ring is
drawn by dragging from one end (or the center) to the other end (or the edge), clamped to its maximum
(`drawnAreaAim`). The room still decides who is caught.

### A list of chosen creatures (current, SPELLS-8.T14, D118)

An action whose targeting is `CHOSEN_CREATURES` with an authored `maxTargets` (Mass Healing Word, Prayer of
Healing, Mass Cure Wounds, Magic Missile, Acid Splash, Chain Lightning, Scorching Ray, Eldritch Blast), or with no cap
on a list that names each creature once (SPELLS-4.T2a3: Pass without Trace), takes the fifth target, `{ kind: 'ACTORS', actorIds, scene }`, built from
`encounterActionTargetKind` and offered as `{ kind: 'ACTORS', maxTargets?, area, allowRepeatedTargets? }` (`area` is the `RADIUS` the
spell names, or null). It is a reusable target kind, not a spell field: any chosen-creatures policy the compiler
accepts uses it. The compiler accepts one only when the outcome is a heal, unscaled dice damage, a per-creature save (an `ANY` disposition, a `SAVING_THROW` trigger and no repeated targets) or a per-ray attack (an attack trigger, repeated targets allowed, no shape), the list resolves (`chosenCreaturesCap`: a fixed cap, no cap on a list that does not repeat creatures, or a cap
scaled by the cast level or the Character's level and resolved first by `resolveChosenCreaturesTargeting`, which reads `spellCastLevel` and `characterLevel` from the descriptor; the Character's level is the sum of its class levels, set on the entry point by `buildCharacterSpellCastActions`), and the shape is absent or a sphere, cylinder or circle
whose range is a distance. A willing list also accepts a timed grant (SPELLS-4.T2a3: Pass without Trace): the room plans one
active effect per chosen creature, as it does for a link or a form. One `RESOLVE_ACTION` carries the whole list (D118: one cast, one commit, one slot
spend, one undo; one action per creature is rejected because it breaks undo atomicity).

The room (`nativeEncounterActorsRules.ts`) refuses an over-cap list, and a creature named twice unless the
targeting allows repeated targets, then rolls: a list that names each creature once shares one frozen roll tape, so
every creature gets the same heal, and `executeEncounterActorsAction` builds one occurrence per entry
(`encounterChosenActorEntries`). **Projectiles (current, SPELLS-26):** when the targeting allows repeated targets, each
entry is one projectile (Magic Missile's dart): it rolls on its own tape, resolves as its own child with its own
occurrence, lands on the hit points the creature's earlier entries left (`createEncounterHitCarry` for the
executors, `advanceAreaPrepared` for the room's plan), and carries its own concentration check. An earlier
entry is carried as it settles, not as its action reads it: a damage interception that held the creature up, and the
use it spent, are already counted when the next entry lands (`interceptionsAfterSettling`, RULES-9.T4a). Every
executor that may hit a creature again (chosen creatures, an attack list, an area's collisions) carries its hits this
way. The slot is spent with the
caster's first entry only; the transport allows a repeated id and leaves the rule to the action. `rollsPerTarget`
travels from the room to persistence so every projectile gets a roll card. A shaped list needs `scene.point`; the room prepares the point as a point area
(`prepareAreaScene`, so range and sight warnings are the area's) and refuses a chosen creature outside the
sphere (`catchEncounterAreaActorIds`). An unshaped list takes no point. Warnings are gathered across the list
and deduplicated (`evaluateEncounterActorsRuleWarnings`); a creature in a shaped list is not range-checked
itself, because the picked point carries the range. The commit reuses the `ENCOUNTER_AREA_ACTION` root and
children with a null `area`; `encounterChosenActorsChecksum(actorIds)` is the root's caught checksum, so the
persistence side (`areaCommitPersistence.ts`) checks every id belongs to the Encounter and commits each as
perceived by the caster. **Saves (current, SPELLS-26):** a list whose plan is not `SINGLE_GRAPH` (Acid Splash,
Chain Lightning) is not executed in place: `planNativeLiveEncounterActorsAction` hands it to `sealReachSaves`, the
point area's own open path, so the list pends on one sealed save per distinct creature and resumes through the
area's Answer, Legendary Resistance, GM removal and Commit planners. Damage is rolled once for the cast and
replayed per creature on one frozen tape (`createFrozenRollTape`), so a failed and a successful save share the
dice they have in common. **Rays (current, SPELLS-26):** a list whose trigger is an attack (Scorching Ray, Eldritch Blast) goes the same way, but each entry is one ray: the roller is the caster, not the creature, and a creature that several rays are aimed at has one entry (and one sealed attack roll) per ray. Every entry has its own occurrence (`encounterChosenActorEntries`; a creature's first entry keeps `encounterAreaTargetOccurrenceId`), `EncounterAreaTarget` and `EncounterAreaTargetTest` carry it, and the pending summary lists `{ actorId: roller, targetActorId, request }`. **One ray at a time (current, QUALITY-13.T1c1):** every ray is sealed when the list opens, but the caster answers them in the order the creatures were named. `encounterAreaSaveAwaiting(area, target)` returns null for a caster-rolled entry behind an unanswered one, so the pending summary lists only the next ray, and the Worker, Convex admission (`actionResumeAdmission.ts`) and `markEncounterAreaSaveTested` refuse an answer out of turn. A ray's answer runs the single-target driver to its outcome (`advanceEncounterListAttacks` calls `advanceNativeActionGraphs`; the TEST is sealed against the cast-time binding through `testBinding`, the OUTCOME runs on the hit points the earlier rays at that creature left, chained by `bindingAfterHitPoints`). Every die the ray rolled (an auto-rolled d20, dice after the d20, damage) is kept on its entry as a roll tape (`rolls`) beside its answer; later rays and the commit replay the kept rays from their tapes, and a replay that would roll a new die throws. Nothing lands until the last ray is answered and the list commits under its one root. The driver is given no reaction, on-hit, Legendary Resistance or d20-window input here, so a ray still opens no interstitial and the pending context holds no reaction state. The GM removing a creature removes only the rays at it that are still unanswered; a ray already answered keeps its entry and tape and settles with the list, and a creature with no unanswered ray cannot be removed (the GM can still void the action). The pending context's `superRefine` allows a repeated creature only when the caster rolls, a `rolls` tape only beside an answer, and an answered caster-rolled entry for a creature in `removedActorIds`. **Corpus guarantee (SPELLS-26.1):** every SRD `CHOSEN_CREATURES` spell with a cap either compiles as a list or is refused for the reason the same effect cast at a single target is refused; the corpus test derives this from the real compiler, so it needs no list of exceptions. The pending context (`EncounterAreaActionPendingContextDto`) seals a null `scene`
and `area` for a list read against no Scene or naming no area, and a null `token` for a creature with no token
on the Scene read; `requireAreaActionPendingRoot` then checks the sealed creatures plus the GM's removals equal
the named ones, and, when the list names an area, that each is still inside it (a point area instead requires
the caught set to equal the sealed one). An immediate list (heals, projectiles) still commits whole in the
room; `executeEncounterActorsAction` refuses an outcome that asks for evidence. A spell that takes a list is refused when sent at one creature
(`TARGET_UNAVAILABLE`).

**One preparer and one cast window (current, QUALITY-13.T1b):** an attack at one creature, a point area and a
list all prepare the caster's action on a creature through `prepareCasterActionOnTarget`
(`nativeAreaPreparation.ts`); the single-target path passes what only it reads (its Scene, state and source
loaders) as the `attack` option. Every list, immediate or sealed, passes its creatures to the cast window
(`openReachCastWindow` with `chosenActorIds`), so a chosen creature may answer being chosen (D137) before its
save or the ray at it is rolled. **A used reaction is a child (current, QUALITY-9.T1d1, D219):** the chosen
reaction runs as its holder's own action on itself (`TARGETED_SELF`, resume `REBIND_TEST`), so its cost and
effect are in the room before the list goes on. The resumed list prepares every creature from the room as the
child left it (`prepareReach`), so an immediate list resolves, and a sealed list seals its saves or rays,
against the reactor as its reaction leaves it; no planner derives or holds a reaction's effect, and the list's
commit carries none. Undoing the list undoes its reaction children with it, and voiding the held list voids
them.

**A ray's hit is answered per ray (current, QUALITY-13.T1c2b, D219):** each ray of a sealed list is rolled
through the per-target function every attack uses (`advanceAreaRay` drives `advanceEncounterListAttacks` with
`advanceNativeActionTarget` as its host), so a ray that hits a creature holding a `HIT_BY_ATTACK` reaction
stops on that offer in its own snapshot, and the drawer asks the reactor before any later ray is rolled. A
decline settles the ray with the d20 the offer kept. A chosen reaction launches the holder's child; the resume
(`planNativeLiveEncounterAreaRayOffer`) seals every unanswered ray again from the room as the child left
it, then rebinds the held ray's kept d20, so the reaction's effect counts for that ray and every later one,
and a reaction already spent is not offered again. Rays answered before the reaction keep the binding they
were rolled against (`testBindingJson`) and the commit replays them with it, so an earlier hit stays a hit.
After a reaction step the remaining rays of an automatic roller are rolled in the same command. The
[persistence guide](persistence.md) describes the stored shape and its fence.

**A ray's hit offers its caster's on-hit riders per ray (current, QUALITY-13.T1c4, D123, D219):** the same
per-target function raises the caster's optional on-hit riders at each ray that hits, once its creature's
reaction is answered, and the ray stops on that `ON_HIT` offer in its own snapshot. The caster's answer goes
through the same continuation as a reaction answer (`planNativeLiveEncounterAreaRayOffer`) and is kept with
the ray as its `onHit` audit; a later ray at the same creature and the commit replay the hit from the offer's
retained TEST and that audit (`heldOnHit` on `advanceNativeActionGraphs`), so the rider's dice are rolled once
and kept in the ray's roll tape. A cast settles one slot and one pool: `onHitCandidates` withholds a slot or
pool rider once an earlier ray chose such a one (`chosenBefore`), and the commit folds the chosen riders into
the cast's one Character spend. Riders an open weapon-attack offer grants (`grantedByEffectId`) are not offered
on a list.

**A ray owes its creature's incoming gate (current, QUALITY-13.T1c5a):** every ray is its own attack, so
`advanceAreaRayAim` runs `advanceNativeIncomingGate` (a `WARD` origin held by the ray's creature) as the ray's
turn comes, before its aim is heard. The root command and its fingerprint do not change. A prompted caster's
ray is held on an `INCOMING_GATE` pause in its own snapshot (`holdEncounterAreaRay`); the caster's d20 answers
it through the list's ordinary answer (`planNativeLiveEncounterAreaAnswer`, step `GATE`). A pass is kept as
that ray's `passedIncomingGate` and grants nothing to a later ray at the same creature. A ray that fails is
lost: it stays in the list, answered by the gate's d20 (`testedJson`) with `lost: { gate }`, and the turn
passes to the next ray. An auto-rolling caster's gates are rolled as each ray opens. The commit skips a lost
ray's replay, counts it for no earlier attack on its creature and writes one child receipt for it
(`buildEncounterLostRayStoredExecution`: `ENCOUNTER_GATED_ACTION` with `parentOccurrenceId`, spending and
applying nothing); a list whose rays are all lost commits its spend with no effect. Known limits: only
attack-roll rays are gated (a save-based chosen list is admitted as before), a passed ward's immunity grant is
not written for a ray, and a lost ray's save is not carded (a ward save is not carded for one attack either).

**A stopped ray may be turned, that ray alone (current, QUALITY-13.T1c5b):** a ray whose gate fails is offered
another creature before it is lost, through the single-attack offer (`offerNativeAttackRetarget`, with the
creatures the list removed or left unaffected left out). The ray is held on an `ATTACK_RETARGET` pause in its
own snapshot; the list reads it as its caster's decision (`ATTACK_RETARGET_CHOICE`), never rolled for them,
and with nobody to offer the ray is lost at once. The answer goes through `planNativeLiveEncounterAreaRayOffer`
(`{ response, retarget }`) to `answerAreaRayRetarget`. `DECLINE` loses the ray as a failed gate does. `OPTION`
turns it inside its own entry (`turnEncounterAreaRay`): the entry keeps its place and occurrence, takes the
chosen creature, its token and a roll sealed against it as it stands now (`prepareAreaTargetNow`), and appends
the failed save to `retargeted`. The ray's aim then opens afresh on that creature, its own ward owed again. The
root command and its fingerprint still name the creatures the list named, so entry occurrences and the named
counts are told by `encounterAreaNamedActorId` (the holder of the first ward that turned the ray), while
receipts and outcomes use the creature the ray is aimed at. A GM removal takes only the unanswered rays at a
creature, and is refused while an unanswered ray turned on that creature would have to leave with it. The
offer filters as one attack's does (creatures the caster sees, on the Scene the list read); the chosen creature
is then held to what one attack turned on it is: an immune one is refused (`refuseImmuneTarget`) and so is one
that raises a warning the cast did not acknowledge (`reachRuleOverrides` over that creature: range, defeated,
excluded creature type), with the offer kept. Known limit: a list bound to an area does not check that the
chosen creature is inside it.

### Passive effect on reaching 0 hit points (current, SPELLS-33.T6e1)

An authored Effect with invocation `{ kind: PASSIVE, triggerCode: HP_ZERO }` and a saving throw is a creature
trait that fires when the holder is defeated (Balor Death Throes). Discovery normalizes it to a
`SAVING_THROW` area action but lists it in `raisedActions` under a `DEFEATED` raise-action hook (see
[Event hooks](#event-hooks-current-rules-2t5a-c-adr-0039-decision-4)), never in `available`, so it is not an
ordinary action: a submitted `RESOLVE_ACTION` that names it is refused, and only a defeated holder's raised root
resolves it. After a command commits, `raiseRoomHpZeroEffects` (`roomEncounterHpZeroTriggers.ts`, called
once per command by the room's after-commit step `settleRoomEncounterAfterCommit`, not per root) diffs the newly defeated creatures and
raises each holder's effect as a `CASTER_CENTERED` area through the SYSTEM admission described in
[persistence](persistence.md). Auto-roll victims settle in the commit that raised it; a manual roller gets an
`AREA_PENDING` in that commit. The burst is centred on the defeated token's footprint and catches every
actor in range, allies included, except the holder. It never recurses: the burst's own defeats raise nothing
(deferred edge case in the SPELLS-33 workbook).

Several system-trigger children of one command (QUALITY-11.T2): each child moves the Run, so the SYSTEM
admission of an HP-zero or START_OF_TURN child accepts the Run at its parent's version plus the committed
sibling children before it (`countCommittedSystemSiblings`, the same descendants allowance pending answers use for
reaction children). It still rejects `VERSION_STALE` when any command that is not a sibling child of that parent
moved the Run, or when the child names another version. A rule-raised child is proved by its failed-save window and
a Legendary Action continuation by its delegation, so neither is affected. A passive start-of-turn
effect compiles with activation `FREE` (`encounterFeatureActionCapabilityDiscovery.ts`): the System fires it, so it
spends none of the holder's action economy, and a second passive on one holder is not refused for a spent Action.

### Passive effect at the start of the holder's turn (current, SPELLS-33.T4i1a)

An authored Effect with invocation `{ kind: PASSIVE, triggerCode: START_OF_TURN }` is a creature trait that
heals its holder as its turn begins (Oni and Shield Guardian Regeneration: a `HEAL` outcome behind a
`TARGET_HIT_POINTS_AT_LEAST` result-block gate). Discovery lists it in `raisedActions` under a `TURN_STARTED` raise-action hook, never in
`available`, and refuses any outcome but `HEAL` as unavailable with a clear reason. The gate compiles to the
same hit-point band as `TARGET_HIT_POINTS_AT_MOST` (`hitPointGateBand`), so a gated heal is a version 2
`dnd5e.heal-proposal` operation. After a START or ADVANCE_TURN commits, `raiseRoomStartOfTurnEffects`
(`roomEncounterStartOfTurnTriggers.ts`) raises each effect of the creature whose turn began as a self-targeted
`ACTOR` root (`systemTrigger.trigger: START_OF_TURN`), admitted by the SYSTEM admission when the parent is the
turn command and the holder still has the turn. A player-submitted `RESOLVE_ACTION` that names the trait is refused,
so it is never a free heal. Sunlight and running water are deferred edge cases. The same self `ACTOR` root
carries a rule's failed-save action (`systemTrigger.trigger: RULE`, ATTACK-16.T1c2b; see the optional combat
guide), raised by `raiseRoomRuleEffects` after the start-of-turn effects.

**Damage taken since the turn began (current, SPELLS-33.T4i1b1).** A creature or custom actor carries an optional
`damageTypesSinceTurnStart: {damageTypeId, commandId}[]`. `withDamageTypesTaken`
(`encounterDamageTypesSinceTurnStart.ts`) is the only place it grows: `planEncounterMechanicsBatch` calls it for
every DAMAGE application with a resolved amount above 0, and every mechanics write (actions, areas, movement, turn
and zone effects) lands through that plan. The record is keyed by the root `sourceCommandId`, so an action's undo
removes exactly what it dealt (`revertDamageTypesTaken`). A START_OF_TURN root reads the record, then
`clearHolderDamageTypes` empties it in the same commit and stores the cleared entries on the root's
`clearedDamageTypes`, so damage dealt during the holder's own turn suppresses only the next trigger. The
suppression gate that reads the record is described below (T4i1b2). A rule-raised START_OF_TURN root is not
separately undoable today (its parent is the turn command), so the stored `clearedDamageTypes` is restored only once
turn undo reverses it; turn commit and turn undo are unchanged.

**Gate kinds and damage-type suppression (current, SPELLS-33.T4i1b2).** `systems/dnd5e/effectActionGates.ts` holds the one
gate-kind table (`DND5E_GATE_KINDS`: `HIT_POINT_BAND`, `DAMAGE_TYPE_SUPPRESSION`). Each kind owns its operation inputs, its
node inputs, `admits(inputs)` and `evidenceAdmits(evidence)`; a gated proposal (`contractVersion` 2) always carries every
kind's inputs, an unauthored gate is wide open, and authorization is the conjunction of the table, so a new gate kind is
one table entry. A result block authors the suppression as `suppressedByDamageTypeIds` beside `gate`. The prepare path
binds the holder's `damageTypesSinceTurnStart` as the `dnd5e.target-damage-types-taken` fact (bound only for graphs that
carry the input, so ungated checksums do not move), the evidence check requires the fact to match the node binding and
`authorized` to equal the conjunction, and a replay re-derives it. Vampire and Vampire Spawn (suppressed by radiant,
which also covers holy water) and Troll (acid, fire; heals at 0 hit points) author Regeneration this way, and
`CREATURE_VAMPIRE_REGENERATION` is deleted. Sunlight and running water stay deferred edge cases.

**Reduced-to-0 gate (current, SPELLS-33.T4i3a).** `REDUCED_TO_ZERO_BY { damageOutcomeId }` is the third gate kind: a KILL,
CONDITION or fixed HEAL outcome follows only if the named damage outcome of the same path took the target from above 0 to 0
hit points. It is a gate-table entry, not a rung of the `hitPointBand` ladder (ADR 0039). The compiler resolves
`damageOutcomeId` by `entryId` to the earlier damage group's node id and binds it as the literal `reducedToZeroByNodeId`
(`''` when unauthored, so the other kinds stay wide open). The graph cannot see damage defenses, so it admits;
`interpretDirect` holds the proposal back unless a traced DAMAGE application from that node has `beforeCurrentHitPoints > 0`
and `afterCurrentHitPoints === 0` (`reducedToZeroGateHolds`), so resistance that leaves the target standing withholds it.
Gate evidence is checked against the hit points the graph's facts were taken at (`startingHitPoints`), not those left by
earlier applications. A gate naming no earlier damage group of the path is refused at compile time. Adding the input
changed every gated v2 graph's checksum once.

**A follow-up save on its own hit path (current, RULES-7).** The one immediate follow-up save of a hit either ends the
result block that holds the hit's other outcomes, or is the sole outcome of its own result block, on any `ON_HIT` path
of the same Effect and wherever that path is authored (`immediateFollowUpSaveEntries` in `effectActionNestedSave.ts`).
The second shape lets the save's path carry its own `restrictions`: "if the target is Medium or smaller, it must
succeed on a saving throw" is a second `ON_HIT` path restricted by `CREATURE_SIZE`, holding only the save (the
Gladiator's Shield Bash, the Gibbering Mouther's Bites). Each path's restrictions are read on their own
(`entryOwed`): a withheld save is not rolled and its bands apply nothing, while the damage is dealt, and a withheld
damage path leaves the save. The owed damage and rulings are applied first, then the save. An Effect with two
follow-up saves on a hit is still refused, and a hit point maximum reduction in a save band reads the damage of the
save's own result block only.

**What a Character's hit save binds (current, RULES-7).** The save of a hit is rolled against a fixed DC, a derived one
(8 + bonuses) or the attacker's spell save DC (`SOURCE_SAVE_DC`); `isImmediateFollowUpSave` admits all three, and
failed-by rows read whichever it is. The attacker's DC is settled on the action (`action.save.dc`) and bound
on `nested-save-test`: a spell cast binds the spell save DC of the source it is cast through, an item's or a class
Feature's hit binds the Character's own spell save DC, and a Character with none is refused at binding ("D&D nested
save needs the save DC of its source, which has none."); no DC is ever defaulted. The hit's primary damage may scale
with the cast level (`PER_LEVEL` dice): the level rows of one outcome share its entry, the cast's row is rolled
(doubled on a critical hit), and the action's roll bound counts the largest row, so it holds at the highest slot. A
failed save that repeats at the end of the target's turns freezes the DC of the hit's save, not the Armor Class the
attack was rolled against (`nestedD20` in `prepareEncounterActionEffectPlans`). A hit that also leaves a lasting effect of its own
beside the save is refused ([Deferred edge cases](../roadmap/future-enhancements.md#deferred-edge-cases-watch-for-in-real-use)).

**A repeated save against a derived DC (current, RULES-7).** `dnd5eRepeatSave` (`effectActionFollowUp.ts`) is the one
rule for a save an effect repeats. It holds a fixed DC in the plan, and for `SOURCE_SAVE_DC` or a derived DC
(8 + bonuses) names `castSaveDcFactKey`, so the DC the action's use settled is frozen into the effect when it starts
and is never worked out again or defaulted. A derived repeat is admitted only when its formula (`baseDc` and bonuses;
the ability saved with may differ) is that of the save the action settles (`actionSettledSavingThrow`: the action's
own saving throw, else its zone's entry save, else the save its hit calls), because that is the only derived DC a use
resolves. It covers an action's own recurring save, a failed save's repeat, a hit's nested save and a placed zone's
entry save. Still refused, each with its own message: a repeat whose derived formula differs from the settled save's
(no repeat plan, so the action is not automated), a relationship's recurrence ("D&D relationship recurrence saves
against one fixed DC.": a hold settles no saving throw), and a zone no Character action places with a settled DC, that
is a Creature's or an encounter Feature's action, a passive zone ("A zone that uses its user’s save DC needs it
resolved.") and an environmental zone, since only a Character's action resolves a derived DC
(`resolveSavingThrowDc`).

**A roll table on a hit (current, RULES-7).** A roll table authored on an attack's `ON_HIT` or `ON_CRIT` path is one
more outcome group of the hit's merged OUTCOME graph (`hitRollTableGraph` in `effectActionRollTable.ts`). The table
die is rolled once and never doubled; the landed row's dice are the attack's damage, so they double on a critical hit
and take the attack's damage-die reroll, and an `ON_CRIT` table rolls only on a critical hit. The roll reaches the
player's dice and the shown result the way a save's table does (`rollTableRoll` outputs). A passive Feature's table
rides a hit like its other riders, keyed by its entry, so a Feature acquired twice rolls it once
(`mergeOnHitRiders`). An optional rider's table is rolled, and its lasting row held, only on the hit its attacker
chose it for (`entryOwed`). A hit that also calls an immediate follow-up save, its own or a rider's, rolls its tables
after its damage and before that save (`immediateFollowUpSaveEntries` sets the tables aside; the save stays the hit's
last outcome). A lasting row is held by its own plan on the landed face. `admitHitRollTables` refuses, each
with its own message: a row that rolls the table again, a lasting row beside an immediate follow-up save (one plan
holds what a hit leaves), a second lasting table, a table mixed with direct outcomes on its path, and a table with
no direct hit damage before it (an attack whose whole damage is rolled on a table). A Creature's authored attack
compiles and settles its table through the same path.

A proposal the gate holds back stays an authorized application candidate in the trace, so the Character receipt's coverage
rule excuses it (current, RULES-3): `heldBackByReducedToZeroGate` in `packages/schema/src/shared/ruleExecutionMechanics.ts` asks
the same question as the interpreter through the shared `damageReducedTargetToZero`. A test path's proposal binds the gate
itself; a nested save band binds it on its gate node, and the excused proposals are those that read the path that node
hands on and share the named damage's authored path and target. The named damage and every ungated proposal stay owed,
and nothing is excused once the damage did take the target to 0. Held effects freeze a duration graph, never the gate,
so turn-effect and spatial receipts need no such exemption.

### Creature feature attack roll modes near an enemy (current, SPELLS-33.T6d3a, D165)

A Creature's feature `ATTACK_ROLL` advantage or disadvantage grant (`conditionalAttackAdvantageGrants`, Pack Tactics and Assassinate) reaches
its own attack rolls through `creatureFeatureAttackContributors`, merged beside the active-effect contributors in
`prepareEncounterActionMechanics`. The grant's `ENEMY_NEAR_TARGET { feet }` restriction (an EQUIPMENT context, as a
rider's) folds to a deferred `ENEMY_NEAR_TARGET` condition (`max` is the distance); a Character's item checks still
fail it closed. `featureModifiersReadEnemyProximity` makes the preparation load the Scene's enemy proximity for a
grant that reads it, so the contributor holds only with a Scene and an able enemy of the target within the distance.
"Enemy of the target" is the disposition-based set a rider uses, which equals "an ally of the attacker" when the
attacker is hostile to the target. Disarm attacks do not read these grants yet.

**Target has not taken a turn (SPELLS-33.T6d3b, D165).** Assassinate authors the same grant with
`TARGET_HAS_NOT_TAKEN_TURN` (no parameters) in place of `ENEMY_NEAR_TARGET`; it folds to a deferred
`TARGET_HAS_NOT_TAKEN_TURN` condition. `featureModifiersReadTargetTurn` makes the preparation call the optional
`loadTargetHasNotTakenTurn` supplier, which the session worker backs with `readNativeLiveHasNotTakenTurn` (the
`INITIATIVE_ROUND` capture; no stored state): the target is a participant still `READY` in round 1. The same
supplier serves opportunity attacks. Limitation: a Creature reinforced into a later round never reads as having
yet to take a turn, and the attacker's own first-turn clause is not gated. The automatic critical hit against a
surprised Creature and the Bugbear's Surprise Attack stay description-only (the engine has no surprise step).

**Against a creature the holder holds (SPELLS-33.T8a, Q30a, current).** An ATTACK_ROLL `ROLL_INFLUENCE` domain may name
`againstHeldConditionTypeId`: the grant applies only to attacks against a creature the holder holds through an actor
relationship it applied that imposes that condition (Mimic Grappler and the Grappler feat author "a creature you are
grappling" as Grappled). Preparation reads `encounterHeldConditionTypeIds` from the Run's active effects and passes the set to
both contributor paths (`creatureFeatureAttackContributors`, `creatureActiveGrantAttackContributors` and the
profile's `characterAttackRollContributors`) through `modifierHeldTargetApplies`. The Sheet policy never receives a
held set, so a flagged grant stays out of Sheet roll modes. Nothing is feature-specific. The escape-check penalty of
Mimic Adhesive and the feat's Pin are not automated (see future-enhancements, "Held-creature riders").

**Holder in bright light (SPELLS-33.T6d1, D189).** Sunlight Sensitivity (Drider, Drow, Duergar, Specter, Wight,
Wraith), the Vampire's Sunlight Hypersensitivity and the Cloaker's Light Sensitivity author `lightSensitivityGrants`: an `ATTACK_ROLL` disadvantage per attack
domain plus one Wisdom `ABILITY_CHECK` disadvantage, each gated by one `HOLDER_IN_BRIGHT_LIGHT { requiresDaylight }`
equipment condition (daylight for Sunlight Sensitivity, any bright light for the Cloaker). One predicate, one flag,
not two. It folds to a deferred `HOLDER_IN_BRIGHT_LIGHT` condition; `featureModifiersReadHolderLight` makes the
preparation call the optional `loadHolderLight` supplier, and `deferredGroupMet` holds the condition when
`brightLight && (!requiresDaylight || daylight)`. The session worker backs the supplier with
`readNativeLiveHolderLight` (the locked Scene read, refusing a Scene that moved) for a direct action, and with
`measureHolderLight` on the captured Scene for a movement-reaction attack from the reactor's own square.
`daylight` is Scene state (`settings.ambientIllumination.daylight`, default false) that the GM sets with the existing
`SET_SCENE_AMBIENT_ILLUMINATION` command; `resolveSceneDaylightAt` is `scene.daylight` and a resolved level whose
System render class is `LIT` at the holder's square, so a torch-lit square on a non-daylit Scene is bright without
being daylit. Deleted kinds:
`CREATURE_SUNLIGHT_SENSITIVITY`, `CREATURE_CLOAKER_LIGHT_SENSITIVITY`. Limitations: the Wisdom (Perception) check
disadvantage is authored but has no live consumer (no Creature Perception roll exists; Creature ability checks roll
only in contests); there is no roof or indoor daylight model (see future-enhancements). The Vampire's disadvantage covers every ability. Its 20 radiant start-of-turn damage and the Cloaker Phantasms' bright-light dismissal ship as MANUAL_ADJUDICATION GM rulings (D187a; pieces in future-enhancements). Deleted kinds also include `CREATURE_VAMPIRE_SUNLIGHT_HYPERSENSITIVITY` and `CREATURE_CLOAKER_PHANTASMS`.

### Caster-centered radius areas (current, SPELLS-22)

An `AREA_CONTENTS` action whose range is Self and whose shape is a sphere, cylinder or circle, or whose sphere,
cylinder or circle is authored `centeredOnUser` whatever its range (Find Traps' "any trap within range" over its
120 ft range, QUALITY-15.T3ac3), takes the fourth target, `{ kind: 'CASTER_CENTERED', sceneId, expectedSceneVersion }`: it names no origin or direction. The
origin is the caster's own token (`evaluateEncounterCasterCenteredAreaTarget` returns the `RADIUS` shape; the room
reads the caster's token with the Scene and seals its position), and the sealed area is the same `RADIUS` shape a point area seals, so no persisted shape changes;
the caster-centered meaning lives in the persisted command's target kind. "Within N feet of you" is measured
from the edge of the caster's space (D114): `spatialTokensWithinSpaceRadius` catches a token whose footprint
shares positive area with the caster's footprint grown by the radius (a rounded rectangle, so a Large or
Huge caster reaches farther than a Medium one), by the same strict overlap rule as every area (D103), and never
catches the caster. `catchEncounterAreaActorIds` takes `fromCasterSpace` for it; the room and
`requireAreaActionPendingRoot` both set it from `command.target.kind`, and the latter also checks the sealed
origin is still the caster's token. The authored targeting has no "includes the caster" option, so the caster
is always excluded. Everything after the catch is the point-area pipeline; an outcome that leaves a condition or
lasting effect is refused whole until SPELLS-19, and a moving aura is SPELLS-20.

### Directed areas: cone, line and caster-origin cube (current, SPELLS-13)

An `AREA_CONTENTS` action whose range is Self and whose shape is a cone, line or cube takes the third target,
`{ kind: 'DIRECTED', origin, toward, sceneId, expectedSceneVersion }`. The origin must lie on the caster's token
footprint (`isDirectedAreaOriginOnToken`) and `toward` is the point the area is aimed at. `encounterAreaTargetKind`
is the one range × shape table (point, directed, caster-centered or unsupported) that the compiler, the choice target and the
evaluators share; a target of the wrong kind is `TARGET_UNAVAILABLE` (a direction for a point action, a point for a
directed action and anything else for a caster-centered one each say what the action takes), as is an origin off the
footprint, and each refusal has its own message (`UNSUPPORTED_AREA`, `ORIGIN_OFF_CASTER`). The caster's token is
read with the Scene, so the evaluators take it as given; a Scene without it makes the read throw
`Action Scene token context is stale.`, which the room answers as a generic `UNAVAILABLE` (not a
`TARGET_UNAVAILABLE` refusal).
`evaluateEncounterDirectedAreaTarget` returns the Scene-unit shape, and everything after it is the point-area
pipeline above: the same `ENCOUNTER_AREA_ACTION` occurrence, sealed saves, frozen damage, GM removal, commit and
undo. The pending guard (`requireAreaActionPendingRoot`) checks the sealed origin and direction against the command.
Catching (`spatialTokensInsideArea`, for every area) is strict positive-area overlap, so a creature the area
only touches along an edge or at a corner is not caught (D103, user ruling 2026-10-14). Lasting and moving zones use the same rule through the same predicate (`footprintOverlapsSpatialGeometry`): entry, start-of-turn effects (`encounterTurnEffectPerception`) and movement-reaction perception (`encounterMovementReactionPerception`) see a zone only when the footprint shares area with it, so touching its edge or a corner never catches (SPELLS-24); a directed shape needs the
caster's token among the Scene's tokens, which it excludes (it throws without it: the Scene read has already failed without the caster's token, so a missing caster here is an invariant failure). A cone is the triangle from the origin to a
far edge as wide as it is long; a line is a rectangle, 5 ft wide unless authored (a scaled or non-positive
authored width is refused at compile). A Self cube follows the 5e rule that its origin lies on a face of the
cube (`cubeFromSideOutline`; for a caster whose side is off the grid lines the picked place may not contain the pressed
point, a deferred edge case): the side faced is the dominant axis of `toward`, the face is flush against
that side and slides along it, snapped to the Scene's grid lines, according to where the origin lies along the
side, so a corner origin catches exactly the cube's squares (9 for a 15 ft cube). The places are the grid lines
whose cube shares positive length with the caster's side, and each place owns an equal share of the side, wherever
the caster stands on or off the grid. The sealed shape carries `cellSize` and `gridOrigin` (the Scene grid's origin;
a gridless Scene snaps to 5 ft squares from the Scene origin) for that snap. Token rotation is ignored: the footprint is axis-aligned. The stage aims the area with one
`VttAreaAim { origin, toward }` (`vttSceneRenderer.model.ts`): the player presses on their token's edge
(`nearestFootprintEdgePoint`) and drags the direction (the press, drag, release and cancel are
`createVttAreaAimGesture`, `vttAreaAimGesture.ts`, which the renderer's pointer handlers call), and the outline drawn is `directedAreaOutline` (a point cube
uses `pointCubeOutline`), the same geometry the room catches with.

**Placed zones (SPELLS-17, current).** An authored `MANIFEST` `ZONE` `PLACED_SPACE` outcome is a point-area action
that leaves a zone behind instead of catching creatures. The System compiler (`zonePlacementPlan`) turns the
outcome into a `zonePlacement` on the v5 `CHARACTER_ACTION` compiled entry: label, shape, trigger modes, the entry
graph (the authored save, `ON_SAVE_FAIL` damage and, when authored, a `STOP_CURRENT_MOVEMENT` that surfaces as the
graph's `movementInterruption` output; a made save may deal the same dice halved, as a second gated dice set (`damage-success-*`) behind a 0.5 multiplier, and a PER_LEVEL `SPELL_CAST_LEVEL` damage row is picked by the action's own cast level, so each slot level freezes its own graph) and an optional lingering modifier-grant template (its modifiers, senses and
`LIFECYCLE` `END` `endTriggers`). Only point shapes (`SPHERE`, `CYLINDER`, `CIRCLE`, a cube) compile; a directed zone (cone, line, a
Self cube) and any authored feature the System cannot honor in full (a second component, behavior or outcome, an
unmodeled field, a save DC other than fixed, an end event the System never reads) stay manual with
`NOT_NORMALIZED`. The component's `interactionKinds` (a non-empty list; there is no single-kind field) pick what catches a
creature (`zoneTriggers`): `ENTER_SPACE` is ENTER (the path ends inside), `MOVE_ACROSS` is CROSS, and
`ENTER_OR_PASS_THROUGH` is both (`triggerModes`); `START_TURN_IN_SPACE` and `END_TURN_IN_SPACE` are the
placement's `turnTriggers` `START_OF_TURN` and `END_OF_TURN`, and `START_OF_SOURCE_TURN` (D144) is the
`START_OF_SOURCE_TURN` turn trigger, in that order (`SPATIAL_TURN_TRIGGERS`). A zone may have either set or both;
a kind the System does not model keeps the whole zone manual. A zone outcome may have no save (D144, SPELLS-20
T6a): a behavior whose invocation is not `SAVING_THROW` and whose entries are `ON_USE` damage compiles, through
`unsavedZonePlacementPlan`, to one unmodified damage dice row dealt in full: a frozen graph of plain
`evidence.integer-range` dice and a `proposal-on_use` node, no d20 or `test` node, no adapter facts and no pinned
DC. It may act at turn boundaries and, since D154 (SPELLS-4.T1b), on a movement trigger; a halved or modified
roll, a stop or any other outcome is refused. Both the turn and the movement paths answer dice with no d20 policy:
`isDamageDieRequest` accepts a plain integer range, the executor resumes a damage die with `d20: null` when the
effect has no policy, `awaitsSpatialDamageDice` routes those dice to the zone's source as roller, and a paused
movement contact with no policy is summarized as `ACTION_OUTCOME_EVIDENCE`.
Target-bound turn effects (`encounterTurnEffects`, SPELLS-33.T6n1) pause the same way: a turn-effect candidate pins
`sourceActorId`, its `d20Policy` and, once its save resolved, that d20 as `diceStage`. The save goes to the held
creature's controllers, the damage dice (after a failed save, or with no save) to the effect source's controllers
(`spatialPendingRollerActorId`, ADR 0034 decision 3), each auto-rolled by its own roller's preference through
`settleAutomaticSpatialEvidence`; a paused die is `ACTION_OUTCOME_EVIDENCE` and is answered through
`resumeTargetBoundActiveRuleEffectWithAnswer`, as a zone's is. A held creature's relationship `recurrence` (Chain
Devil's 2d6 piercing) is the first turn effect that rolls dice.
The turn stage (`selectTurnZoneContacts`) gathers contacts over every bound token: the boundary creature's own
zones at its boundary, and, at the start of its turn, each other creature standing in a zone it is the source of
that acts at `START_OF_SOURCE_TURN`. Contacts run in canonical zone turn order (`followsInZoneTurnOrder`: target
actor id, then effect id), each creature gets its own execution through the existing candidate, execution and
persistence path, and the stored zone phase holds one chained mechanics batch per caught creature (at most
`MAX_ENCOUNTER_ACTORS` transitions). `persistEncounterTurnZoneEffects` reads the Scene's token bindings through
`readEncounterActorTokenBindings` (the `ACTOR_TOKEN_BINDINGS` capture on the Worker) and settles caught creatures
in the order a spatial prefix does (`orderSpatialSettlementActors`: Characters by source id, then creatures by id). `collectSpatialTurnCandidates` (shared/vtt) is the
containment seam for turn triggers: it applies `spatialEffectAffects` and the per-turn limit, as movement does.
A Creature's passive zone (D144, SPELLS-20 T6b) is a PASSIVE feature Effect manifesting one zone that acts at its
source's turn; discovery returns it in `passiveZones`, never as an action. `planEncounterPassiveZones` plans one
TOKEN-anchored zone per such feature of each Creature bound to a token, with no maintained state and an id fixed by
the Encounter, actor and feature Effect. One persistence helper, `placeEncounterPassiveZones`, creates them: at the
START terminal before the incoming zone phase, and at a GM token bind in a PREPARED or ACTIVE Run (D147); the room's
turn preparation plans the same START records (`plannedSpatialEffectRecord`). Removing the Creature, or unbinding or
rebinding its token, deletes them first. While the source is defeated its passive zones stay stored and drawn but are
`suppressed`: `toSpatialInstances(effects, actors)` derives the flag from the Run's defeated actors for every
candidate seam (turn contacts, movement and forced movement), so a revived source has them again without a new
placement. The same flag holds a zone whose `spatialState.unlit` is set (QUALITY-15.T3w): it catches no one until the GM
lights it. The SRD Balor's Fire Aura (T6c) is the first SRD passive zone.
A Creature's passive damage trigger (SPELLS-33 T6e3a) is a PASSIVE feature Effect with `triggerCode: INCOMING_DAMAGE` and a non-empty
`damageTypeIds`, whose single FIXED outcome is a timed self `APPLY_GRANT` (roll-mode or speed modifiers, `turnAnchor` the holder's end of
turn). It is derived, not stored: `discoverEncounterFeatureActions` returns it as `passiveDamageGrants` (compiled by the System adapter's
`passiveDamageGrantPlan`), `prepareNativeIncomingDamageGrantTriggers` makes the effect each would create, and `targetEndedEffects` returns
`{endedEffects, releases, grants}` for the damage dealt: ended effects release first, then grants are created, and a held grant from the same
source feature (`authoredEffectId`) is ended in the same call, so a repeat hit replaces the expiry. The action root writes the grants through
the settlement and the receipt's `grantEffectTransitions`; persistence checks their origin is the holder, and undo deletes them. Creature
holders only. The turn-zone, melee-retaliation, legendary and movement-reaction roots call the same seam (T6e3b): melee retaliation records
the grants as `grantEffectTransitions` and the conditions the ended effects released as `releasedConditionIds` on its evidence (persistence
refuses a settlement whose created grants differ; it returns the ended effects, which the action root keeps in `consumedGrants`, so undo deletes
the new grants, then restores the ended and replaced effects and their released conditions), and
the movement-reaction root records them as `grantEffectTransitions` beside `ended`. Each area target's outcome calls it and creates the grants beside its other effects (`grantEffectTransitions` on its batch; the area root
keeps the ended effects in `consumedGrants`). A move's zone damage calls it at each contact, before that
contact's saves (`movementContactDamageEnds`, `DAMAGE_GRANT` settlements; QUALITY-14.T2e2d2, D220, see "Movement damage ends").
A zone component may lend its occupants `occupantSaveBonus` (D155, SPELLS-20 T5a) instead of a behavior: every saving throw, the
source and its allies, a fixed amount or a source ability modifier with a minimum. It compiles only on an untriggered SOURCE
zone with no other component rule, whose entry is a lasting one-node graph; a radius may scale by class level. A source
ability-modifier amount or a class-level radius compiles only on a PASSIVE zone, since only placement on a known source
resolves them; a FIXED bonus may also ride a cast zone. Placement pins both (T5b): `planEncounterPlacedZone` takes a
`PlacedZoneSource` (ability modifiers and class levels) and records the resolved integer amount, and the caller sizes the
area from `zoneShapeAtSource`. A Character's PASSIVE feature zones (D155) are discovered from `passiveZoneSources`, the
server-only candidates and entry points `buildCharacterActionRuleFacts` sets aside instead of offering them as actions,
and placed by the same `planEncounterPassiveZones`, which takes each Character's current rule evaluation
(`characterRules`) and resolves the zone against its ability modifiers and class levels; a Creature resolves against its
snapshot ability scores. `placeEncounterPassiveZones` reads those rules through the host's `readCharacterRules`, as the
Campaign owner reads them; a Character whose rules are unavailable keeps no zones.
The same SOURCE zone may instead (or also) carry `occupantConditionImmunity` (D155 amendment, SPELLS-31.T4r): condition
type ids it keeps off the source and its allies, compiled and placed under the same rules and persisted on the placement.
At target preparation (T5c) `encounterOccupantAuras` finds the auras holding an actor (its token footprint shares area
with the zone, the source is the actor or its ally, a defeated Creature source is suppressed); the Worker reads them
through the internal `OCCUPANT_AURAS` turn capture, and `withEncounterOccupantAuras`, applied after
`withEncounterHolderDefense` in `prepareNativeLiveMovementTarget`, skips a Character source that is unconscious, adds the
largest save bonus to every save row's modifier, so the bound save fact records it, and joins the aura's condition ids to
the target's `conditionImmunityIds`, which every condition application reads. The target records both
(`occupantSaveBonus`, `occupantConditionImmunityIds`) and `rebuildEncounterTurnTarget` reapplies them, because turn stages
rebuild caught targets from raw facts. The immunity refuses new applications only; a condition held on entry stays.
`MELEE_HIT_ON_SOURCE` (D153, SPELLS-20 T6d1) compiles to `retaliatesMeleeHits: true` on a SOURCE zone (refused on any
other attachment) and adds no movement or turn trigger. A placement may also carry `sourceGrant`, the one APPLY_GRANT
authored beside the zone manifest, compiled through `modifierGrantEntryPlan` as a timed grant counted on the
active-effect clock, independent of the zone's lifetime. Both are persisted (T6d2a): the area commit creates the
grant on the placer as `zoneSourceGrant`, recorded as the area root's `sourceGrantTransition`, and undo deletes it
before the zone. A melee hit (`isInstalledMeleeAttackTrigger` with a range) on a creature whose own retaliating zone
contains the attacker runs `selectMeleeRetaliationContacts` and `planEncounterMeleeRetaliation`: each zone executes
against the attacker with system-rolled dice, as one attacker mechanics batch carried on the action receipt's
`meleeRetaliation`, which persistence re-derives from the locked Scene and refuses when stale. Opportunity attacks
(T6d2b) run the same step in `planReaction` with the mover at the reaction's contact, carried on the reaction
application; Legendary Action attacks run it through `prepareTurnLegendaryActions`' `meleeRetaliation` port, carried
on the window's application. Both replay from that evidence (`retained`), so a staged response or a later window's
re-run rolls no fresh die.
A creature's passive melee trait with no zone (Remorhaz Heated Body, SPELLS-33 T4k2) is the same zone derived from the
trait: a PASSIVE effect whose melee attack trigger and distance range say how near a hitter must stand, with direct
dice damage on `ON_USE`. `passiveMeleeRetaliationZone` (given the System's attack kind) stands for it as a SOURCE sphere of that range with one
`MELEE_HIT_ON_SOURCE` component whose behavior is the trait's own effect, so discovery, placement on the token, the
selection, the system-rolled plan, persistence and the damage-ends seam are the zone path above. Placement centers every
passive zone on its holder whatever range its trait authors. A hit by touch is not modeled.
A component that authors `requiresFullyWithin` (Stinking Cloud, SPELLS-20 T4b3a) is compiled onto the placement and
instance, and the turn seam then catches only a creature whose whole footprint lies inside the area (edges may touch
its boundary); the compiler refuses it on a zone with a movement trigger. A component's
`automaticSaveSuccessImmunityDamageTypeId` (D141: one optional authored damage type id, any type) pins that
damage type as an adapter fact on the zone entry; when the target holds an IMMUNITY defense to it, the dnd5e binder sets
the `SAVE_AUTO_SUCCESS` outcome rule (the mirror of D94's `SAVE_AUTO_FAIL`), so the made-save path runs whatever the
roll. A "does not breathe" rider has no creature fact and stays unauthored (a deferred edge case).
A zone's failed save is one composable outcome set (D142, SPELLS-20 T4b3b), not a list of shapes: damage rows, at
most one `STOP_CURRENT_MOVEMENT`, at most one `APPLY_GRANT`, at most one System-vocabulary `CONDITION` and at most
one `LOSE_ACTION`, with at least one outcome; a made save still only deals damage. The set holds one graph outcome
(damage or the condition) beside the stop, grant and lost Action, so damage plus a condition stays manual until
SPELLS-4.T1e. With no graph outcome the entry binds the save's `test` node, and the executor accepts the empty
applications of a path that has no proposal node. A `LOSE_ACTION` (D141) compiles only on a zone acting solely at
the start of a turn and sets `failedSaveLosesAction` on the compiled and stored placement. The turn stage
(`prepareEncounterTurnZoneEffects`, which now takes the reusable `definitions`) then evaluates the target's Action
through `evaluateEncounterActionEconomy` after the start-of-turn refresh and, when it is unspent, consumes it with
`consumeEncounterActionEconomy`; the spatial turn execution carries `actionEconomy` (the transition, or null when
the Action was already spent, a second zone at the same boundary included). `persistEncounterTurnZoneEffects`
refuses a transition on a zone that does not cost the Action or on a path other than `ON_SAVE_FAIL`, and settles it
through `consumeNativeActionEconomy`, which checks the stored actor's checksum.
The turn stage that runs them lands with SPELLS-20 T4b2b. SRD text
that says a creature "enters the area" (Caltrops, Ball Bearings) authors `ENTER_OR_PASS_THROUGH`, so a drag that
ends beyond the field still triggers the save and, on a failure, stops at the first field square it entered. The System, not the authored zone, owns the placement defaults: `planEncounterPlacedZone` sets
`movementKinds` to voluntary, forced and teleport movement, `activation` to `REPEATABLE` and `visibility` to
`PUBLIC`. The compiled zone stores only the grant contribution the planner reads: the zone row's own
`recurrence.endTriggers` stays empty, and the creature's grant takes its end events from the grant template. The
action opens no area occurrence (`placesZone` on the pending root; a summoning cast's `placesSummon` likewise
catches nobody): it commits the spend and a
`liveSessionPlacedSpatialEffect` per zone component (see the bands below) in the same transaction as every other
area commit. The zone is
built by `planEncounterPlacedZone` (FIXED, `SCENE_ABSOLUTE`, a cube as a polygon via `pointCubeOutline`), stored
through `createPlacedSpatialEffect` (refused with `TARGET_UNAVAILABLE` at `MAX_SPATIAL_RULE_EFFECTS_PER_SCENE`), named
on the area root in `placedSpatialEffectIds`, and deleted by GM undo (`actionRevert.ts`) like a D99 grant. A concentration
zone compiles `zonePlacement.maintenance` (the same policy shape as a plan's `maintenance` in `activeEffectPlans`);
`prepareEncounterActionMaintenance` selects it, so a zone-only cast opens Concentration and the zone depends on that
state (`maintainedEffectStateId`, D135). A zone no Concentration holds whose authored duration is timed
(Grease, Guardian of Faith; QUALITY-15.T3ag) compiles `zonePlacement.duration { startsAt: 'PLACEMENT', expiration }`
(`withZoneSettings` in `effectActionZones.ts`): `TICKS` of its source's turns, or `CAMPAIGN_MINUTES` past the turn bound
(D222). `startsAt` is the plan-level hook for when the count begins; only placement is built. Each record the zone places
stores `anchor: 'SOURCE'` with a `TICKS` expiration decremented at `START_OF_TURN` (so an N-turn zone ends as its source's
Nth turn after the cast starts), or a `CAMPAIGN_MINUTES` expiration stamped `expiresAtCampaignMinute` at placement. The turn
commit counts the incoming actor's turn start off the zones it placed after the incoming zone stage
(`persistEncounterZoneTicks` over `planEncounterZoneTicks`) and deletes those it ends. A `CAMPAIGN_MINUTES` zone still ends
with its Run, since spatial rows are Run-scoped (`finishedRunRows.ts`); no clock pass reads its stamp. An untimed or scaled
duration leaves the zone `INDEFINITE`. When a
creature fails the zone's entry save, `persistLiveMovementSpatial` copies the zone's grant template under the
movement's origin onto that creature (`planSpatialEntryGrant`, built from the grant entry; it does not stack per
authored zone entry). The grant's frozen graph is provenance only (`actionEffectPersistence.ts`,
`encounterActionEffectReceipts.ts` read its source identity and checksums), so it reuses the zone's. A grant
whose `recurrence.endTriggers` names `ON_HIT_POINTS_REGAINED` ends in `persistEncounterMechanicsBatchPlan` when any
application heals at least 1 hit point (a `HIT_POINTS_REGAINED` event, see "Event hooks"). An effect whose `recurrence.endTriggers` names `ON_LONG_REST` (Contact Other Plane, SPELLS-4 T2a1b) ends when its Character holder finishes a long rest (`activeEffectEndsOnRest`); the Sheet's `COMPLETE_REST` deletes it and releases the conditions only it held (`settleCharacterEndedEffects`). A standing effect (SPELLS-31.2) is a passive APPLY_GRANT whose lifecycle names End On triggers and a `returnsOn` rest: it has no duration and is held while its Active Rule Effect exists. Character `COMPLETE_REST` (CHARACTER origin, OWNER scope) and the Creature rest (ENCOUNTER origin and scope, its receipt recording `armedEffectIds` for undo) re-create an ended one through `prepareRestStandingEffects` (`standingEffectPlans.ts`, which reaches the Encounter rules; the Sheet lists them from `standingEffects.ts`, which the browser may read); an End On trigger ends it through consumed-grant persistence, so undo restores it, and a CHARACTER-origin incoming-attack ward is owned by its holder. A timed condition whose duration is `UNTIL_DISPELLED` (Sequester, SPELLS-4 T2a4) counts no turns and lasts until the GM ends it or an authored end trigger does. A zone whose component authors `choosesUnaffected` (Spirit Guardians, SPELLS-20 T4c) lets the caster designate creatures at cast: the choice
DTO advertises `choosesUnaffected` on its zone target (`POINT`, `CASTER_CENTERED`, `WALL`, `RING` or `ZONE_OPTIONS`), the cast command carries optional
`unaffectedActorIds` on the zone's target (the Worker refuses it for an action whose zone does not offer it, or for an id
that is not an Encounter actor), `planEncounterPlacedZone` stores it on the placement, and `collectSpatialMovementCandidates`
never catches a listed creature. An ON_USE `CHOICE` path whose every option places one zone (Spirit Guardians'
radiant or necrotic damage, SPELLS-20 T4e, D140) compiles to a cast-time pick, `compilation.zonePlacement =
{ options: [{ optionId, label, zone }] }`, each option freezing its own zone graph; the options must share
attachment, spared-creature choice, Concentration and any save at the caster's DC, or the action goes manual
(`zoneChoicePlan`); each may have its own area (D154: Wall of Fire's straight wall or ring). The action's facts
read that shared save from every option (`zoneEntrySavingThrow`). The choice DTO lists them as a `ZONE_OPTIONS`
target, each option with its own target; the cast command names one as `choiceOptionId` on the target it aims, and
the Worker places that option's zone (`chosenZonePlacement`), refusing a missing or unknown pick and a target kind
the picked option does not take (`prepareCasterSource`); later triggers run the stored definition. A zone with no
save (Wall of Fire) authors a PASSIVE `ACTIVATED` behavior whose ON_USE path deals the damage, so its trigger rolls
the dice with no d20; the caster's controller rolls them. A `CHOICE` path whose options place no zone (Protection from
Energy's damage type, Blindness/Deafness's condition, SPELLS-30, D148) compiles to `compilation.choice =
{ options: [{ optionId, label, activeEffectPlans, executionPlan }] }`, exclusive with `zonePlacement`. Both pickers
narrow the action to one option with `castChoiceOptions`, which restores each option's own result kind from the
compiled entry's `optionGroupKind`. The options must share their test and maintenance graphs, or the action goes
manual. The top-level plans hold the first option. The choice DTO lists the options as `choiceOptions` on the
`SELF`, `ACTOR` / `ACTORS`, `POINT`, `CASTER_CENTERED` or `DIRECTED` target, and the cast command names one as
`choiceOptionId`. An area's pick is made once at cast and lands on every creature the area catches: the room prepares
each caught creature with the same pick (Antipathy/Sympathy, QUALITY-15.T3ab, `nativeRoomAreaCastChoice.test.ts`). A read that shows only the shared test before any pick (the target
modifiers) passes `readsSharedTest` and reads the top-level option.
An option may author `initiatorCheckInfluence`, a System roll-influence code (MOVE-2.T2b). It does not make a
separate test: the compiler copies it onto the option's entries. `prepareEncounterBasicActionContest` reads it from the
picked effect and merges it into the initiator's check as one `AUTHORED` contributor (`<optionId>:pick`) through
`mergedRollContributors`, so the System cancels it against the actor's other roll-mode contributors. An influence on an
action whose check is not a contest is refused by `compileCastChoicePlans`.
Creature feature actions compile the same way: discovery calls `compileCastChoicePlans` for any compiled effect with
`castChoiceOptions` (Vampire Spawn Claws and the Vampire's Unarmed Strike are damage-or-grapple picks, SPELLS-33 T3a6),
and a failing option makes only that action unavailable (D54). A flow that cannot prompt (opportunity attacks, reactions,
Legendary actions, turn flows) prepares with `firstOptionByDefault`: the first authored option is the no-prompt default.
`prepareEncounterActionSource` is the one place the picked option's plans replace the top-level ones. It refuses
a missing or unknown pick (`CastChoiceUnavailableError`, `TARGET_UNAVAILABLE`) before any roll. A zone whose component authors `maxApplicationsPerTurn` (Spirit Guardians "first time on a turn", SPELLS-20 T4b1) is compiled onto the placement and instance, and `collectSpatialMovementCandidates` drops a candidate whose `effectId:actorId` entry in the run's `zoneApplications` already holds the limit for the current `turnSequence`; the terminal movement publications record the settled executions with `recordZoneApplications` (see persistence.md). A zone whose component authors `bypassAtHalfSpeed`
(SRD "through the area at half speed") can be crossed carefully (decision Q2): the voluntary `MOVE_SCENE_TOKEN`
command carries an optional `carefully` flag, the movement cost doubles for the path's footprint share inside that
zone, and the flag reaches candidate evaluation so that
zone's save is skipped (`collectSpatialMovementCandidates`; forced and teleport movement ignore it). Both the
bypass and the doubled cost apply only to zones the mover can see (`isVisibleHalfSpeedField`: `PUBLIC`, or
`spatialState.revealed`), so a hidden zone triggers whatever `carefully` says. The tabletop
learns which fields offer the choice from `halfSpeedFields` on the Encounter session state (visible, scene-absolute
placements only through the same predicate, read once by `readHalfSpeedFields` for both the Convex read and the room push); the stage's drag
preview offers "Move carefully" and "Move normally" before sending. A zone's authored `movementCostMultiplier`
(D154: more than 1, up to 100) and `blockingRules` (including the new `BLOCKS_SIGHT`) compile onto the placement.
A component whose only rule is `blockingRules` or a cost multiplier places like terrain, with no trigger modes.
`CREATURE_MOVEMENT` (D227, QUALITY-15.T3y6b) marks the spatial instance `blocksMovement` (`toSpatialInstance`), and
the Worker refuses a fresh non-teleport route whose mover's center crosses the zone's boundary
(`spatialPathBlockingEffect` in `@artificer-toolkit/shared/vtt`, `MOVEMENT_BLOCKED`); a zone anchored on the mover's
own token moves with it and never blocks it. Resilient Sphere, Wall of Force and Forcecage author it.
A zone's own component may author `perDistanceMoved` (D156, SPELLS-4.T1h): placement resolves it to the
placement's `distanceStep` in Scene distance units, and `collectSpatialMovementCandidates` raises one `ENTER` candidate
per whole step the footprint travels inside, measured by the Scene grid and carrying its `step` ordinal, so the loop runs
the frozen entry once per step. A finished spatial execution that drops a voluntary mover to 0 Hit Points stops the move
at its contact (`spatialExecutionStopsMovement`); a forced move stops there too (D170).
The multiplier slows only a mover the zone catches (SPELLS-20 T4d, refining D154's "every mover"): `zoneMovementSegmentMultiplier` (shared/vtt) skips a mover that `spatialEffectAffects` spares (designated unaffected, or a defeated Creature's suppressed passive zone) and the token a `TOKEN` zone is anchored to, so Spirit Guardians never slows its caster while a wall the caster placed does. The room's movement charge (`encounterMovementPublication`) and the tabletop's drag-route label (`formatSceneRoute`) both price a walk through it, the label from `movementCostZones` on the Encounter session state (`readSessionMovementCostZones`: visible zones, token zones only when the viewer's projection lists the source, designations filtered to listed actors). A zone whose only component prices movement (Entangle's difficult terrain, D156) compiles from its appear save (`zonePlacementPlan`).
A zone may author more than one component (D154 amendment): the first covers the zone's shape, and each later one
authors `region: { kind: 'SIDE_BAND', distance }` and compiles to `zonePlacement.regionComponents` (at most one
today), each with its own label, triggers and frozen entry, sharing the zone's Concentration and never sparing
designated creatures. A band is only beside a `WALL` or `RING`: its target offers `sideBand`, the command must name
`side` (`LEFT`/`RIGHT` of travel from `from` to `to`, or `INSIDE`/`OUTSIDE` a ring) and a command for a zone with
no band must not (`evaluateEncounterZoneTarget`: `SIDE_REQUIRED`, `SIDE_NOT_OFFERED`). The Worker places the
band as its own FIXED record (`planEncounterZoneBands`, geometry from `wallSideBandGeometry`: the wall plus the
distance on that side), so every record a cast places is named on its root, removed by undo and ended with its
Concentration together.
A zone authoring `componentsMustResolveInOrder` is layered instead (D223, amending D154; QUALITY-15.T3v1): it has 2
to `MAX_ZONE_LAYERS` components, none with a region, each a layer covering the zone's own shape. The first compiles
to the zone's own record and each later one to `zonePlacement.layerComponents` (its own label, triggers and frozen
entry, sharing the zone's Concentration if any). A layered zone is a `PLACED_SPACE` zone whose every layer has one
behavior and none acts per distance moved (`placedSpaceZone`, `zonePlacementPlan`). The Worker places one record per
layer on the zone's anchor (`planEncounterZoneLayers`), each with its 1-based `placement.layerIndex` (the zone's own
record is layer 1), so the layers are named on the root, undone and ended together. A creature meeting the zone meets
every layer at the same path distance; `compareSpatialMovementCandidates` (and the pending-candidate order,
`compareSpatialPendingCandidates`) settles co-located candidates by `layerIndex` before effect id, and turn
candidates sort the same way, so a crossing runs the layers in authored order rather than by random record id. A
manifest's `designatedCreatureImmunity` compiles to the zone's `choosesUnaffected` (the caster designates spared
creatures at cast; every layer record spares them). `suppressionImmunities: ['ANTIMAGIC_FIELD']` is accepted as
satisfied: no antimagic suppression exists, so nothing can suppress the zone. The manifest's own
`destructionCriteria` (the Prismatic Wall's rod of cancellation) is likewise accepted as the GM's to apply: nothing
in the engine evaluates it, and the GM removes the zone's records with `DISARM_ZONE`; each layer's criteria are the
separate, modeled `DESTROY_ZONE_LAYER` ones (QUALITY-15.T3v7). A zone with no Concentration keeps
one `zonePlacement.duration` (QUALITY-15.T3ag), and `placedZoneRecord` stamps it on every record it places (its own,
each band's and each layer's), so all of a timed zone's layers count the same source turns and expire together.
Destroying layers, the proximity rule, light and the occupied-placement refusal are later slices.
A zone-placing cast may also author an ON_USE `SAVING_THROW` behavior beside the zone manifest (D154 amendment,
SPELLS-4.T1g): the save each creature in the area makes once as the zone appears. The entry-point compiler runs it
as the cast's `TEST_OUTCOME` plan against the zone's aimed area (the wall or ring itself, never its band; its compiler
source carries `zoneAppearSave`, the only test whose area may be a `WALL`), and the
Worker catches the area's creatures as for any area save, so answers, D100 perception, GM removal, Legendary
Resistance, settlement and undo are the area occurrence's own (`prepareCasterSource` sets `appearSave`; the pending
snapshot's `zoneAppearSave` keeps the catch on refresh). A zone with no component is placed with no triggers, one no
creature interacts with (Wind Wall). Its appear save may hold its failed condition (`heldBySource`, Entangle): the
zone carries the `heldCondition`, the cast's own timed condition plan is dropped, and `prepareNativeActionEffectsPlan`
plans the hold (`planSpatialHeldCondition`) under the zone's Concentration; a zone with components cannot, and an
appear save that holds its condition may contribute nothing else.
A component's `requiredSight` (`OCCUPANT_SEES_SOURCE`, `SOURCE_SEES_OCCUPANT`; SPELLS-33.T6e, Chain Devil Unnerving Mask)
gates a save-bearing turn trigger on mutual sight: the Worker's turn preparation reads live perception through
`loadSourceSight` and `prepareEncounterTurnZoneEffects` injects `zoneSightRequirementMet` into the contact's derived facts, and
the compiled save evaluator treats a false value as an unrolled success. Convex persistence trusts the planned executions.
Damage a turn zone or a melee retaliation deals ends the target's effects that end on damage (SPELLS-33.T6e4): the planner
passes `damageEnds` to `planNativeSpatialMovementPrefix`, and both it and persistence call `spatialDamageEnds` over the same
held effects. The releases (`CONDITION_REMOVE`, `TEMPORARY_HIT_POINTS_RELEASE`) append to the target's one mechanics batch after
the zones' applications, persistence checks them against `targetStateAfterEndedEffects` and deletes the ended effects with
`deleteGrants`. Occupant save auras lend bonuses and deal no damage. A move's contacts do not pass `damageEnds`: what their
damage ends and gives settles at each contact, before its saves, as `DAMAGE_END` and `DAMAGE_GRANT` steps ("Movement
damage ends", D220).
A zone condition the zone does not hold may author a timed duration (`conditionDurationTurns`, MINUTE 1 = 10 turns) or
`turnAnchor { TARGET, END_OF_TURN }` with a one-turn duration: it compiles to `heldCondition.holderTurns`, and
`planSpatialHeldCondition` plans a ticking effect whose remaining count the holder's own turn-end decrement runs down,
independent of the zone's lifetime: such an effect carries no maintenance, so it runs on when the zone's Concentration
ends (current, RULES-6.T1d; `planSpatialHeldCondition` returns `endsWithZone`, which the movement, turn and area
commits read). A timed condition whose own result block names the maintenance (`maintenanceDefinitionId`:
"Concentration, up to 1 minute") compiles `heldCondition.maintained` beside `holderTurns` and ends at whichever
comes first, its turns or the zone's Concentration; `heldConditionEndsWithZone` is the one rule both read. `recordsSource` names the zone's source on the condition. This is the held condition's
own expiry; QUALITY-15.T3ag's zone duration, set by `withZoneSettings`, is the separate zone-duration mechanism.
The multiplier applies to every mover for the footprint share of the walk inside the zone: `preparedMovementCost`
gives `measureScenePathMovementCost` a segment multiplier (`spatialSegmentMovementMultiplier`), so each stretch of
a segment costs the highest of the terrain multiplier, the multipliers of the zones the footprint is inside, and
careful doubling, with no stacking. Blocking rules are only projected: cover from them belongs to SPELLS-14, and
zones blocking vision is a future enhancement. Every path that raises a holder's hit points ends its
`ON_HIT_POINTS_REGAINED` grants through one helper, `endGrantsOnHitPointsRegained` (`consumedGrantPersistence.ts`): the
Encounter mechanics batch (a heal, or a death save's natural 20, keyed on the target's hit points rising),
a Character's Sheet command that raises hit points (Convex `executeCharacterSheetCommand` and the room's Sheet command path), and
a GM `UPDATE_ACTOR` edit that raises a creature's hit points. A batch run by an action or area command hands the ended
records to the root's `consumedGrants` receipt, so GM undo restores them with the same id and version; the Sheet, death
save and GM edit paths have no undoable root, so their endings are not undone. The other mechanics-batch callers need no
receipt: basic action check settlement applies only `STABILIZE` and Cleaving only `DAMAGE` and the releases of the effects that damage ended, neither of which raises hit points,
and movement reactions and spatial effects run under `MOVE_SCENE_TOKEN`, which is not an undoable root: `REVERT_LAST_ACTION` refuses it, and the Scene undo (`UNDO_LAST_SCENE_MOVE`) refuses a move that recorded rule receipts, because it restores only the token's position. Concealed and unnoticed zones are below (MOVE-3.3 to 3.6).

**One list of plans (current, RULES-6.T1a).** A compiled `CHARACTER_ACTION` entry (version 5) and each option of
its cast pick hold every lasting effect the action can leave in one list, `activeEffectPlans` (at most 60, so a
20-row table whose rows each hold three effects is legal). A plan that names a `hitPointTier`, a `failedByTier` or a
`rollTableRow` is made only for that tier or row, a plan that names a `resultGate` only on its result paths, and a plan that
names none for every target. `encounterActiveEffectPlans` is the one selector, and it is one filter over the
list: the plans of the tier the target's hit points or its failed save pick (`selectResultTierPlans`) and of the rows the table's
roll landed in, plus every plan tied to neither. The entry version changed with the shape, and no stored row
holds a compiled plan (Character entries are compiled on each load, Creature plans on each use), so nothing is
migrated; an action paused across the deploy is refused by its currentness checksum, which is why the deploy
belongs in a window with no unfinished Run ([ADR 0043](../adr/0043-effect-path-results-array.md)).

**Several plans of one outcome (current, RULES-6.T1b).** One outcome may select several plans, and each becomes
its own active effect that counts down and ends alone. `prepareNativeActionEffectsPlan` prepares every selected
plan and names one the lead: the plan that carries riders, else the one that owns the cast's temporary hit
points (D156), else the first. The others are created beside it, unlinked, so ending one leaves the rest. Each
plan keeps its own maintenance: a plan that names the Concentration ends with it and a plan that names none
runs on, so the SRD data test in `srdEffectCompileGolden.test.ts` requires every lasting plan of an SRD
Concentration spell to name it, and everything an SRD Concentration zone or summon leaves on creatures to be an
appear-save plan that names it or a condition the zone holds. The entry compiler checks each pair of plans one outcome can select together
(plans of different tiers, rows or result paths are exclusive and are not compared): only one can carry riders
or a source immunity, and only one can hold a chosen item, concealment, link, form, relationship, removal from
play or object. Creature plans are planned at use, where `prepareNativeActionEffectsPlan` refuses two rider or
temporary hit point carriers. Two plans may hold the same condition (RULES-6.T1c): each effect owns it against
the target's state before the use, so the condition stays until the last of them ends
(`turnEffectRetainedConditions`, `endedMaintenanceConditions`).

**The lasting effects of one outcome (current, RULES-6.T1d).** One outcome leaves one target at most
`MAX_ACTION_LASTING_EFFECTS` (4) lasting effects: each selected plan is one, and each further timed condition, source
immunity or repeat carrier one more. A block's conditions and grants share its one effect, so the limit counts
result blocks, not what they leave. The receipts (`activeEffectTransitions`), the Legendary evidence and
`classifyCreatedEffects` in persistence read the same constants in `activeRuleEffectLifecycle.ts`
(`MAX_ACTION_GRANT_EFFECTS`, and their derived total `MAX_ACTION_CREATED_EFFECTS`), so a single-target action, an
area child and a Legendary option hold the same number. `compileActionPlans` counts each outcome (one tier, one
table row, one result path) and refuses a Character's action over the limit with "One outcome leaves at most 4
lasting effects."; a Creature's plans are read at use, where `prepareNativeActionEffectsPlan` throws the same
message. Results that never meet (a hit and a miss) are counted apart.

**Legendary options and Concentration (current, RULES-6.T1d).** A Legendary turn window cannot start a
maintained effect, so `optionForCandidate` leaves out a non-area option any of whose plans has a `maintenance`
(read from the plans, never by name; a pick is read by its first option, the one a window runs). The owner's
other options are still offered, and the feature behind the option still runs as a normal action on its own
turn, where it starts the Concentration. An area option is delegated to the area coordinator, which starts
Concentration as any area action does. No SRD Legendary option names Concentration
(`encounterLegendaryAction.test.ts`). A left-out option carries no reason to the GM (deferred edge case).

**Several lasting results of a hit or a failed save (current, RULES-6.T1c).** A rolled test whose results hold
two or more lasting result blocks compiles to a plan per block: `testResultBlocks`
(`effectActionResultSequences`) splits the action into one block action per lasting block, the first keeping
everything outside the others, and each plan carries the `resultGate` of its block's path (`entryResultGate`),
so a block on `ON_CRIT` alone is made only on a critical hit. One block, a tiered action, and a grant authored
alike on a hit and a miss compile as before. A turn-anchored block that holds a grant beside its conditions is
one plan with one boundary: a holder anchor is counted by the turn-effect kernel and a source anchor by grant
ticks, exactly as the conditions alone are (`countedByTurnEffects`). `hitLastingResults.test.ts` and the room's
`nativeRoomTestLastingResults.test.ts` prove it for a Character's and a Creature's homebrew attack and save.

**Results that fire again each turn (current, RULES-6.T1d).** A lone recurring result (`dnd5eRecurringPlan`) is held for
any duration `conditionDurationTurns` can count (turns, rounds, minutes, hours, up to `MAX_ACTIVE_EFFECT_TURNS`); a
recurrence with no duration, or one the encounter cannot count, is refused at compile instead of firing once. A rolled
test holds one result that fires again each turn or conceals: the graph has one outcome node per path for it to bind,
so `compileEffectActionGraph` refuses a second with a reason. A recurrence beside a lasting condition or grant stays
two plans.

A result that tiers on the target's hit points (`HIT_POINT_TIERS` path rows, T2i4a) compiles to one
active-effect plan per tier in `compilation.activeEffectPlans`, each carrying `hitPointTier: { atMost }`, beside
`compilation.hitPointTiers` (every ceiling, including a tier that authors no plan; `resultTiers.ts` reads both kinds
of tier, see the failed-by rows below). `hitPointTiers.ts` is the one
place a ceiling is compared with current hit points (the lowest `atMost` the target satisfies wins, none means no
tier); `encounterActiveEffectPlans` picks the target's plan with it and the hit-point-gated proposal operations
decide with it. Tier plans author no maintenance or source immunity, and a cast pick cannot also tier.

A saving throw's `ROLL_TABLE` path (ATTACK-16.T1a, current) rolls its table die in the path's OUTCOME phase
(`effectActionRollTable.ts`): one `dnd5e.roll-table-row-gate` per row authorizes only the rolled row's outcomes, and
the OUTCOME graph's `rollTableRoll` output is the face rolled. A row whose outcome lasts (a timed condition or a grant,
T1a2) compiles to one active-effect plan per lasting row in `compilation.activeEffectPlans`, each carrying
`rollTableRow: { min, max }`. The row's plan is planned from the action narrowed to that
row (`narrowedActions` in `effectActionNarrowing.ts`, the one rule hit-point tiers also narrow by), its outcomes made
direct results of the table's path, and must hold that row (`compiledEntryId` is the row's entry); a row no timed plan
holds, a lasting row on an action with two tables, or rows beside hit-point tiers are refused. A row's grant is the
plan's alone and leaves no OUTCOME node; its timed condition is applied by the OUTCOME graph and held by the plan.
`encounterActiveEffectPlans` picks the row whose faces hold the settled `rollTableRoll` (no row plan when the save
succeeds or the rolled row does not last). Read before the roll settles (`outputs` omitted) every row plan is a
candidate, which is what a multi-creature action's lead (`leadActiveEffectPlans`) reads, and a cast pick cannot also
roll on a table. A timed
condition's last counted turn (D62.2) removes the effect's conditions under `dnd5e.condition-duration`; the stored
turn-effect result binds that removal to the expiring effect itself (an `EXPIRE` lifecycle, its own effect id, no
paths), not to a trace candidate, since the duration node outputs nothing.

A table that repeats (SPELLS-4.T2ps-d1, current) has one `REPEAT_TABLE` entry beside its rows: it lands on a face, rolls
the table `count` more times and skips the `rerollValues` faces. A save-based action rolls those dice in its **TEST**
graph, not the OUTCOME, so the OUTCOME holds only the rolled rows and stays inside the 64-node cap
(`withRollTableTestGraph`; per table path: `table-roll-<path>-die`, `-repeat` gate, and per ray an index request plus
`dnd5e.roll-table-reroll-face`, which maps the index to the n-th face not rerolled so a reroll can never land on one).
The die is asked only when the TEST selects the path, and the rolls are the System's (`asksForOptionalDie` in
`encounterActionRequest.ts`), never a prompt; the sealed-TEST replay reads them back from the retained trace. The TEST
publishes each rolled face as a `rollTableFace_<PATH>_<ray>` output; `rollTableOutcomeTemplate` specialises the OUTCOME
from them (`facts.rollTableFaces`), with LITERAL row-gate rolls, and `rollTableTemplateChecksum` keys the template identity on
rows and repeat together. `requireRollTableTestTraces` (`effectActionRollTableTrace.ts`) re-executes every `table-roll-` node. A repeat on a test-less
action is refused. The OUTCOME's `rollTableRoll` output is the first face; on a repeat table it also publishes
`rollTableLanded`, a LITERAL comma-joined list of every face the die and its rays landed on.

**Merged rows (SPELLS-4.T2ps-d2, current).** A target a repeat table struck in more than one lasting row holds the plan of
each. `encounterActiveEffectPlans` (plural) selects every row plan whose faces hold a landed face, each plan once, so a
row landed twice makes one effect. `prepareNativeActionEffectsPlan` plans each selected plan from the same settled
cast (`prepareNativeActionEffectsForPlan`): the first effect is the action's recurring effect and the others ride beside
it as `riderEffects`, which are unlinked (no `endsWith`), since the rows share nothing and each ends on its own terms. A
row plan carries no rider of its own, so a plan that did is refused rather than merged. The merge is generic: nothing
names a spell, and an action whose result selects one plan is planned exactly as before. Prismatic Spray's indigo and
violet rows are held this way.

**On an area (SPELLS-4.T2ps-d3, current).** A cone of the authored SRD Prismatic Spray runs end to end in the room
(`apps/session-worker/test/nativeRoomPrismaticSpray.test.ts`, a Worker suite file in the Tests workflow, not a browser
journey): the multi-creature lead reads every row plan (`leadActiveEffectPlans`), then each creature's own rays pick
the rows it holds, one effect per lasting row (the area commit's per-target `createdEffects` is bounded by
`MAX_ACTIVE_RULE_EFFECTS_PER_OWNER`, no longer one). Three refusals of the authored spell were lifted:

- `prepareNativeActionTest` (`encounterActionExecution.ts`) paused for a die after a resumed save's d20 as if it were the
  d20 still unsealed; only a TEST with no sealed d20 pauses there now, and the table dice after it are the System's.
- An area settles by replaying each creature's kept answer, which rolled its TEST's table dice a second time. The area
  target record keeps them beside the answer (`testDice`, written from `sealedTestDice` when the save is
  answered), and the replay enters each by its request id; a die the answer did not roll is refused, never rolled.
- A repeat table's OUTCOME holds only the landed rows, so a creature that saved onto a row that does nothing (indigo
  or violet) traced a row gate and no proposal; `interpretDirect` now settles that as owing nothing, as it does a
  direct relationship.

**One TEST seal for every driver (QUALITY-13.T1a1, current).** `advanceNativeActionGraphs`, the single-target driver,
no longer runs a two-phase action's TEST itself. Until the action is in its OUTCOME it calls `prepareNativeActionTest`,
offers what the sealed roll allows between the phases (Legendary Resistance, the target's reactions, the attacker's
on-hit rider, none of the last two when a decoy absorbed the attack) and starts the OUTCOME with
`continueNativeActionAfterTest`. So a table die a TEST rolls after its sealed d20 is the System's on a single target
too, as it is on an area: the roller is asked for the d20 and never for the die after it. Dice a roller owns (the d20,
the dice added to it, single-graph and OUTCOME damage dice) are still asked of a roller who does not auto-roll.
`continueNativeActionAfterTest` takes the driver's `saveWindow`, so an auto-rolled nested OUTCOME save whose target
holds a die still pauses in a `ROLL_WINDOW` (D168).

**One OUTCOME for every answer (QUALITY-13.T1a2, current).** The driver lives in `encounterActionAdvance.ts`, which
imports the phase functions and is imported by none of them. An answer to a pending OUTCOME (a die, a nested save's
d20, its `ROLL_WINDOW`, a `DAMAGE_REROLL`) no longer has its own loop in the driver: the driver rebuilds the TEST
boundary with `reconstructNativeActionTest` from what the OUTCOME retained (`testExecution`, `testRollEvidence`) and
passes the answer to `continueNativeActionAfterTest` as `resume`, with the retained Legendary Resistance, reaction and
on-hit audits. Nothing of the TEST rolls again: the d20 faces and the dice added beside them are entered from
`testRollEvidence`, a window's dice are replayed as `windowDice`, and the table dice the TEST rolled after its d20 are
read back from the retained execution (`sealedTestDice`). The rebuilt execution must equal the retained one, and
`continueNativeActionAfterTest` proves each retained audit against it before it resumes, so a pending OUTCOME whose
TEST or decisions were changed is refused as stale. The caller passes the binding the OUTCOME was sealed with (the
reaction-adjusted one after a used reaction). The driver's own loop serves only a single graph (the sight-held die,
the damage hold). The room passes one `saveWindow` with the action source, so the OUTCOME a Legendary Resistance,
reaction or on-hit answer starts holds an auto-rolled nested save for its target's die as the driver does.

Authoring parity (`packages/authoring/src/nodeRuntime/prismaticSprayAuthoringParity.test.ts`): the spell authored from
the core options publishes the source's result, and the table, repeat and merged-row options are generic.

A test-less action's table (ATTACK-16.T1c2a, current) amends T1a's "save result path only" rule: an action with no
attack, save or check may resolve its one path (ON_USE) through one `ROLL_TABLE`, rolled server-side in its single
DIRECT graph (`directRollTableGraph`). The graph is the same table graph a save's OUTCOME phase runs (table die, row
gates, path-gated row outcomes, `rollTableRoll` output), admitted by the same rules, so the row plans and
`encounterActiveEffectPlans` work unchanged from the DIRECT outputs. The table must be the action's only path. Tables on
an attack's or a check's result paths stay refused.

**Placed-zone damage dice (SPELLS-20 T1, D133, current).** A zone whose failed entry save deals authored dice
(`valueKind: 'DICE'`, a plain `NdM`) compiles those dice into the zone's one frozen entry graph: `damage-enabled`
(the movement-interruption authorization) gates one `evidence.optional-integer-range` node per die, sum nodes add
them, and `proposal-on_save_fail` takes the last sum as its amount. A die is therefore an ordinary roll request
(`isDamageDieRequest`), not a second graph. A flat modifier, bonus, scaling or half damage on a zone is refused
(`unsupported`; half damage is SPELLS-20 T4). Each spatial candidate runs the d20 stage and then its die stages: the
pending candidate carries `diceStage` (the resolved d20) while the dice are answered, and every answer is one
`resolutionCommands` entry (`ENTER_INTEGER` or `SYSTEM_ROLL` for a die). The d20 belongs to the contacted creature;
the dice belong to the zone source's controller (`spatialPendingRollerActorId`: the source actor, the target when the
zone has no source), honoring that controller's auto-roll, and the GM may answer for anyone. The recorded dice stay in
the stored execution trace, which settlement reconstructs from (`reconstructTargetBoundActiveRuleEffectCompletion`), so a
settled entry never rerolls. `retainedSpatialReplayFaces` also replays the dice, but no caller passes `retained`
today. The movement that triggers an entry is not an undoable root (above); GM undo of a dice zone
removes the zone with its spreading Action, as for every placed zone.

**GM environmental zones (MOVE-3.2, ADR 0038, current).** The GM command
`PLACE_ZONE` carries an authored `MANIFEST` `ZONE` `PLACED_SPACE` outcome (the zone `outcome` node map's values) and a
Scene point. `planEncounterEnvironmentalZone` (`encounterEnvironmentalZone.ts`) wraps it in the passive Effect an item
leaving it authors and runs the same `compileEffect`, `bindEncounterEffect`, `compilePassiveZone`,
`evaluateEncounterZoneTarget` and `planEncounterPlacedZone` path, fixed to the Scene with `origin.sourceActorId: null`.
No creature stands behind it, so a zone that needs one (maintenance, a cast save DC, a source grant, retaliation,
unaffected picks, required sight, a non-fixed escape DC, a source-turn trigger or a source-ability save bonus) is
refused as `TARGET_UNAVAILABLE`. `placeEnvironmentalZone` (`encounter-persistence`) stores it with receipt
`{ spatialEffectId }`, and GM undo (`REVERT_LAST_ACTION`) deletes it. Entries then settle as every placed zone's do.
On the tabletop, `CampaignTabletopZoneTool` (`apps/web`) authors the zone through the shared `FormRenderer` on the
`outcome` node map, sizes it with `pointAreaOfShape` (`shared/vtt`, the same reading the area actions use), aims it
through the stage's point-area pick and sends `PLACE_ZONE`. It offers undo while the placement is still the Run's last
action, sending `REVERT_LAST_ACTION` at the placement's committed version so a later command makes the undo stale.
The stage draws each placed zone's outline (SPELLS-17, `vttSceneRenderer.model.ts`), filtered per viewer for concealment.

**Concealed zones (MOVE-3.3, server current; GM DC input and map outline on web pending).** A zone fixed to the Scene
may carry a spot DC and a disarm DC, each a flat number (`FLAT`) or the placer's Stealth or Sleight of Hand roll result
(`PLACER_ROLL`). They live in the zone's mutable `spatialState` (`concealment: { spotDc, knownByActorIds }` and
`disarmDc`), not its placement, because the GM sets them at placement (`PLACE_ZONE` `spotDc`/`disarmDc`) or later
(`SET_ZONE_DCS`, GM-only, receipt `{ spatialEffectId, before, afterVersion }`; GM undo restores `before` while the zone
is still at `afterVersion`). `withZoneDcs` (`encounterZoneConcealment.ts`) makes the placer, the zone's
`origin.sourceActorId`, know of a newly concealed zone; a GM-placed zone has no placer, so only the GM knows of it.
A ZONE manifest can author `camouflage: { spotDc }` (MOVE-3.4), a `HeldEscapeDcAuthored` (`FIXED`, or `SOURCE_SAVE_DC` for the cast's save DC pinned at placement). `placedZoneRecord` passes it to `withZoneDcs` as a `FLAT` spot DC, so the zone is concealed from everyone but its placer on placement; a GM-typed `spotDc` overrides it, and an environmental (GM) zone refuses `SOURCE_SAVE_DC` because it has no source.
Concealment is separate from the placement's `visibility`/`revealed` pair, which hides a zone from everyone until it
triggers. `readEncounterSessionState` redacts per member once, for Convex and the room alike: the GM reads every zone,
and a player reads a concealed zone only when one of the actors they control is in `knownByActorIds`
(`zoneConcealedFrom`), so `halfSpeedFields`, `movementCostZones` and the new `placedZones` (the outlines the map draws)
leave it out. Only the GM reads the DCs in `placedZones`. The movement path still triggers a concealed zone for every
mover.

**Reveal and disarm (MOVE-3.7, current).** `REVEAL_ZONE` (GM-only, `actorIds`) adds the chosen Characters to
`knownByActorIds` (`withZoneRevealedTo`), so they read the zone like its placer, and their sightings settle (removed). It shares `SET_ZONE_DCS`'s receipt (`before`/`after`) and its undo
(`revertZoneState`, which also restores the settled sightings). `DISARM_ZONE` (GM-only) deletes a zone fixed to the Scene that no Concentration holds; its receipt keeps
the whole zone (`definition`, `lifecycle`, `placement`, `spatialState`) and the GM's undo recreates it under the same id
(`revertZoneDisarm`). `IGNITE_ZONE` (GM-only, QUALITY-15.T3w) clears `unlit` from a zone placed waiting to be lit
(`igniteZone`); a lit zone is `TARGET_UNAVAILABLE`. It shares the `before`/`after` receipt and `revertZoneState` undo, which
puts the zone out again. The zone GM commands run through `executeZoneCommand` (`zoneCommand.ts`). The disarm DC stays
GM-only in `placedZones`, including for a player who was shown the zone. A botched disarm is the GM's call.

**A proximity rule (QUALITY-15.T3v3, D223, current).** A `PLACED_SPACE` zone may author a `proximityRule`: a behavior
that acts on a creature within `distance` of the zone. It compiles to `zonePlacement.proximityComponent` (the `reach`,
plus a record plan like a layer's: its own label, trigger, `requiredSight` and frozen entry). The Worker places it as one
more record on the zone's anchor (`planEncounterZoneProximity`), a `FIXED` / `SCENE_ABSOLUTE` halo whose geometry is the
zone's area grown by the reach (`expandedAreaGeometry`; a cube's or wall's corners stay square, so the halo reaches a
little past the reach there), named on the root and ended with the zone like a layer. `START_TURN` becomes the
`START_TURN_IN_SPACE` interaction and `MOVE_WITHIN` becomes `ENTER_OR_PASS_THROUGH` (QUALITY-15.T3v3b), so a creature
that moves into or through the halo meets it, through the same movement contacts as any zone.
`requiresSight` becomes the `requiredSight` value `OCCUPANT_SEES_ZONE`: the Worker's `loadPointSight`
(`readNativeLivePointSight` at the zone's anchor point) says whether the occupant sees the zone, and a creature that
does not succeeds on the save unrolled, like the source-sight values. Both paths read it through one
`zoneSightContactFacts` (`encounterSpatialCandidateExecution.ts`): at a turn boundary from where the occupant stands,
and on a move from where the occupant began it (its walk's first point, `observerPosition`), so a resumed move reads
the same sight however far the pause moved the token. A creature that only gains sight of the zone by moving is a
deferred edge case. A movement contact has no source sight to read, so a zone that needs sight between its source and
occupant and acts on movement is refused at compile. Only a zone left at a Scene point has a fixed point to see; a zone
that follows its source is refused for `OCCUPANT_SEES_ZONE`. A condition a failed save applies for a
duration is held for it generically: `zoneHeldCondition` turns an authored condition duration into
`heldCondition.holderTurns` (a minute is 10 of the holder's turns), and `planSpatialHeldCondition` makes a
condition-ownership effect that expires after that many of the holder's turns (this replaces the old
`endsAtEndOfHolderTurn`, which was `holderTurns` of 1). This is the held condition's own expiry, distinct from a
zone's duration (`withZoneSettings`, QUALITY-15.T3ag), which ends the zone.

**A held condition the holder repeats a save against (QUALITY-15.T3v6, D146, current).** A zone component that
authors a condition with one `FOLLOW_UP_SAVE` (and no damage, stop, grant or lost-action entry) holds it through that
repeated save: `zoneHeldRepeatSave` calls `repeatSaveEffectPlan` (`effectActionRepeatSavePlan.ts`, the plan Flesh to
Stone, Contagion and Hold Person already compile through; it lives apart from `effectActionCompiler.ts` because the zone
compiler cannot import it) and carries the plan, its published graph and the cast-DC fact key on
`heldCondition.repeatSave`. At placement `pinnedHeldRepeatSave` compiles the graph and pins the caster's DC into
`adapterFacts`; `planSpatialHeldCondition` then builds the held effect from it (its own recurrence stage, anchor, save
thresholds and tick count) beside the same condition ownership and escape. Indigo (three failures petrify, three
successes free, not consecutive) holds at the holder's turn end; Violet holds until the source's next turn start, and its
failed save is the plan's MANUAL_ADJUDICATION ruling (plane shift is a GM ruling).

**Destroying a layer (QUALITY-15.T3v2, D223, current).** A layered zone's component may author `destructionCriteria`;
the compiler (`placedSpaceZone`) accepts them only on a layered zone whose manifest authors
`destroyedComponentsRemainDestroyed`, and `destructionMustResolveInOrder` becomes the plan's `destructionInOrder`. Each layer
record then carries `placement.destruction` (`zoneId`: the zone's own first-layer record, which groups its layers;
`inOrder`; the authored `criteria`). `DESTROY_ZONE_LAYER` (GM-only) deletes one such record and refuses a layer while an
earlier layer of an in-order zone remains (`zoneLayerOutOfOrder`, `encounterZoneLayerDestruction.ts`). A deleted layer stays
destroyed. It shares `DISARM_ZONE`'s receipt, which now also keeps the record's `maintainedEffectStateId`, and its undo
(`revertZoneDisarm`). `DISARM_ZONE` refuses a layer record, and `placedZones[].layer` marks one so the drawer offers no
Disarm. The GM's `placedZones[].destruction` lists the criteria as text in
the System's damage terms (`zoneLayerDestructionCriterionText`) and whether the layer is next; players read null. The GM
drives it from the encounter drawer's zone controls. A player destroying a layer by the criterion is later work.
**Unnoticed zones (MOVE-3.6, current).** An actor not in a concealed zone's `knownByActorIds` has not noticed it.
`toSpatialInstances` carries `knownByActorIds` onto the spatial instance, and `crossesSpatialFieldCarefully`
(`shared/vtt/spatial.ts`) lets a careful mover skip the entry save and pay double only in a field it knows of: both
`collectSpatialMovementCandidates` and `preparedMovementCost` read it, so an unaware mover's `carefully` neither bypasses
nor doubles the cost, and entering triggers the zone. Each `placedZones` row carries `unawareActorIds`: every Run actor
not in `knownByActorIds` for the GM, only the player's own controlled actors for a player, and `[]` for a zone in plain
sight. The tabletop offers "Move carefully" only for fields the mover has noticed, and the GM's dragged route appends
"<zone> not noticed by <labels>" for each concealed zone it enters (`formatSceneRoute`).

**Source zones (SPELLS-20 T1b, current).** An authored `MANIFEST` `ZONE` with `attachmentKind: 'SOURCE'` compiles
through the same `zonePlacementPlan` as a placed space (`PlacedSpaceZone.attachment` becomes
`zonePlacement.attachment`); no aura-specific zone logic exists. It must be centered on its user (range `SELF` with a
sphere, so `CASTER_CENTERED`). `planEncounterPlacedZone` anchors it to the user's token (`anchorKind: 'TOKEN'`,
`TOKEN_LOCAL` circle at the token center), so `collectSpatialMovementCandidates` already handles the caster moving onto a
creature (`sourceMoved`) and a creature entering the aura. The circle's radius is the authored radius plus half the
token's width, which equals "from the edge of the caster's space" on-axis and is smaller on diagonals for a square
token (approximation, recorded in the SPELLS-20 handoff). The caster's spell save DC is known only at the cast and a
zone cast has no cast d20, so the zone's entering save is exposed in the action facts (`zoneEntrySavingThrow`), the
sheet resolves `actionMechanic.save.dc`, and the Worker pins it on the zone's `adapterFacts` under
`DND5E_SAVE_DC_FACT_KEY` when the zone is placed (`castSaveDcFactKey` on the zone entry). Zone limits are refused, never
partly honored: half damage, bonuses, scaling, per-turn caps and turn-based interactions stay SPELLS-20 T4.

**Zones left on a failed save (QUALITY-15.T3y6a, current).** An authored `MANIFEST` `ZONE` with
`attachmentKind: 'PRIMARY_TARGET'` on an `ON_SAVE_FAIL` path (Resilient Sphere) is the action's zone
(`placedSpaceEntries`), with `zonePlacement.attachment: 'PRIMARY_TARGET'`. Its save is the zone's appear save
(`zoneAppearSave`), kept with no other outcome because the zone is that save's own outcome, so the compiled plan is
`TEST_OUTCOME` and the inert zone plan holds it for its duration. The compiler requires `CHOSEN_CREATURES` targeting of
exactly one creature and a radius shape; the action's choice is the `ACTORS` cap, not a zone target
(`zonePlacementChoiceTarget` returns null), its target policy carries no shape, so the cast takes no point
(`buildCompiledActionTargetPolicy`), the appear save may hold no outcome entry (`rolledTest`), and the Worker refuses the cast unless it names a Scene with that creature's
token. The cast runs the chosen-creatures path (`sealReachSaves`, then the area commit). `prepareChosenActorsReach`
places the zone at the target's token, anchored to it (`sourceToken` is the target's token, so `zoneAnchor` gives a
`TOKEN_LOCAL` circle of the authored radius plus half the token's width), and `completeAreaCommit` keeps it only when
that creature's save resolved `ON_SAVE_FAIL` and it spent no Legendary Resistance; a made save places no zone and opens
no Concentration. The pending area snapshot records `placesZone` with no area, and the area commit persistence accepts
the zone only as a `TOKEN` anchor on a sealed target's token (`zoneTargetTokenIds`), or no zone at all.

Each choice also carries `range` when its compiled target policy has a measurable one, the range the evaluator that
handles the policy measures. A single-target policy that `singleTargetMeasure` accepts advertises `SELF`, `WITHIN` (Touch
is 5 ft; a distance without a long range, including the 0 ft swarm space), `RANGED` (normal and long) or `UNLIMITED`. A
point-area policy advertises its origin range, which `evaluateEncounterAreaTargetPolicy` measures
(`pointAreaOriginRange`): `WITHIN` the distance (never `RANGED`, the area evaluator ignores a long range) or `UNLIMITED`.
A policy neither evaluator measures leaves it off: a sight or special range, targeting that is not a single target with a
disposition (creature type restrictions only warn: `allowedCreatureTypeIds` names the only types the action affects and `excludedCreatureTypeIds` the types it does not, and `targetingExcludesCreatureType` reads both. Neither the compiler nor the single-target action evaluators refuse a single-target policy for them (movement reactions and area saves still do), the room raises the one overridable `TARGET_CREATURE_TYPE_EXCLUDED` warning for either list, only for a Creature target, since a Character's facts carry no creature type. The compiler refuses an area restriction, so an area spell has no per-target type gate), an area with no supported shape, a path override, or no policy.
`encounterActionChoiceRange` (`encounterActionRange.ts`) is the one mapping. `rangeLabel` is not derived from `range`:
it words the authored range with `rangeLabel` (`rangeLabel.ts`), the formatter the Sheet uses, so Touch reads "Touch"
(its 5 ft geometry stays in `range`) and a ranged weapon reads "150/600 ft" on both surfaces. Only a choice without a
policy keeps the label of its action mechanic.

Per-role visibility and the command flow are in
[live-sessions.md](live-sessions.md#encounter-commands); the decision is
[D103](../releases/v0.1.0-decisions.md).

### One pending-choice pause (current, RULES-2.T4a; ADR 0039 decision 3)

A held `ENCOUNTER_ACTION` occurrence waits on exactly one thing: `pause: { kind, payload }` on its pending
context (`EncounterPauseDto`, `packages/schema/src/shared/encounterPause.ts`). The kinds are `FAILED_SAVE_CHOICE`,
`REACTION`, `CAST_REACTION`, `INCOMING_GATE`, `ATTACK_RETARGET`, `ON_HIT` and `FORCED_MOVEMENT`; the schema checks
each kind's roller and d20 rules in one place. `ROLL_WINDOW` is the same union's member for the post-roll window and is
allowed only in the `ENCOUNTER_D20_WINDOW` context; nothing in `ENCOUNTER_ACTION` may produce it. Adding a kind adds a
union member and its settle, never a second pause field.

Every choice kind shares one lifecycle (`packages/rules-runtime/src/encounterSealedChoice.ts`): open a sealed bounded
choice (`openEncounterSealedChoice`, or `openEncounterAuthoredChoice` for a feature's own graph), take the option an
answer names (`chosenEncounterSealedOption`), and settle with exactly that index (`settleEncounterSealedChoice`). Each
kind's module keeps what was offered and its staleness checksum. The incoming gate is the one member that waits on a
d20 instead of a choice. The rules graphs resume only `FAILED_SAVE_CHOICE`, `REACTION`, `ON_HIT` and
`FORCED_MOVEMENT`; a held cast, gate (a ward's save or a reaction trigger's check) or retarget pauses before the graphs run. GM undo of a held action cancels it
whatever its pause kind.

**Worker handler layout (current, RULES-2.T4b).** `planNativeLiveEncounterAction` no longer answers pauses inline. `apps/session-worker/src/nativePauseHandlers.ts` holds one exhaustive table, `{ [Kind in NativePauseKind]: NativePauseHandler<Kind> }`, so a new pause kind fails to compile until it has a handler. Each handler has `read` (turn the response into that kind's typed answer, refusing a missing decision or die) and, for the kinds the rules graphs resume, `settle` (continue the action into its execution). One module per kind: `nativePauseFailedSaveChoice`, `nativePauseReaction` (`REACTION` and `ON_HIT`, which share the target's current reaction), `nativePauseForcedMovement`, and read-only `nativePauseCastReaction`, `nativePauseIncomingGate`, `nativePauseAttackRetarget`: cast, ward and retarget answers feed their own earlier steps of the planner. Shared types live in `nativePauseTypes.ts`. The planner calls `readNativePauseAnswer` once, then `settleNativePauseAnswer` where it used to branch per kind.

**Live room layout (current, RULES-2.T13a).** `NativeLiveSessionRoom` keeps the Durable Object lifecycle, command dispatch and field wiring; it hands each responsibility to a module with a typed port instead of growing in place. `roomSocket.ts` owns the shared room vocabulary (socket attachment schema, `Admission`, `TransientCache`, `send`, `viewer`, `accountBucket`). `roomSceneCommit.ts` owns the Scene commit paths (fog staging, inline edit/undo/fog publication, geometry and movement-decision commits) and declares `RoomSceneCommitHost`, the stores and room steps (aggregate reload, authorization boundary, fanout, alarm) the room builds once in its constructor. **(T13b)** `roomCommandHost.ts` is now the one definition of what the room lends (`RoomCommandHost`); each module declares the `Pick` it uses (`RoomSceneCommitHost`, `RoomEncounterExecutionHost`, `RoomEncounterBindingHost`). `roomEncounterExecution.ts` runs every Encounter command (the ACTIVE-Run path and the local Encounter path, including movement decisions through `roomSceneCommit.ts`); `roomEncounterBindingCommand.ts` commits the GM's Encounter-to-Scene binding. **(T13c)** `roomCharacterSheetCommands.ts` runs held Character Sheet commands (`RoomCharacterSheetHost`) and `roomChatCommands.ts` runs Campaign chat commands (`RoomCampaignChatHost`), each beside the pure per-command helper it already owned. **(T13d)** `roomAdmissions.ts` (`RoomAdmissions`) owns the socket admission state (admissions, generations, in-flight sign-ins, early-challenge expiries, the one cold admission) and the authenticate, admit, challenge and close steps over it; `roomStorageAuthority.ts` (`RoomStorageAuthority`) owns the single authority activation and the single storage recovery; `roomAggregateLoad.ts` loads and reloads the held aggregate and journals an input reload; `roomActorSweeps.ts` journals actor departures and broken relationships after a commit; `roomLocalPlayAuthorization.ts` overlays unpublished local play onto an authorization read. Each declares the `Pick` of `RoomCommandHost` (plus, for admissions, its own extra steps) it uses. **(T13e)** `roomSceneCache.ts` (`RoomSceneCache`) owns the presented-Scene cache, its generation counter and the persisted copy a woken room restores from; `roomOutbox.ts` (`RoomOutbox`) owns the single publication flush, the checkpoint fence and the chat-backlog save; `roomPreviews.ts` (`RoomPreviews`) owns the transient preview streams, background refreshes and barrier indexes, and fans a sample out from room memory; `roomSceneCommandExecution.ts` runs a live Scene command (replay and rate checks, the write-set, the commit and its fanout). The room is now below the file-size budget; it keeps the lifecycle, socket entry points, command routing and the room-level steps the host lends. **(T13f)** `completeAreaCommit` in `nativeEncounterAreaRules.ts` is now the thin orchestrator of an area commit: it settles the forced movements and their collisions, then hands the rest to three phase modules. `nativeAreaCommitMaintenance.ts` opens the maintenance and zone planner the commit shares and opens the zone-only Concentration; `nativeAreaCommitPlan.ts` plans each creature's outcome in entry order (effects, joined maintained state, damage-ended effects, mechanics, Legendary Resistance audits, stored execution); `nativeAreaCommitPersistence.ts` settles the write-set (the caster's one spend, the settled actors, the Concentration the damage breaks, the rules after it) and returns the `AREA_COMMIT` plan. The phase modules import only types from `nativeEncounterAreaRules.ts`; the Legendary Resistance lookup is lent to the plan phase as a port. **(T13g)** `nativeEncounterAreaRules.ts` is now the planning entry points (action, answer, Legendary Resistance, removal, commit, forced movement) and the seal steps, below the file-size budget. `nativeAreaPreparation.ts` owns the shared area plan types and the preparation of the caster, Scene, reach, targets and cast window; `nativeAreaRevalidation.ts` owns the Legendary Resistance lookup, the sealed-save replay and the revalidation of a sealed or struck creature against current facts; `nativeAreaCommit.ts` owns `completeAreaCommit`, the forced-movement collision settlement and the commit input builder. Imports run one way: planning entry points → commit → revalidation → preparation; the only import back into the planning file is a type.

### Event hooks (current, RULES-2.T5a-c; ADR 0039 decision 4)

An effect or a reaction subscribes to events through authored data; a feature never adds a call site. The pieces live in
`packages/rules-runtime/src/events/` and never import `systems/*`:

- **Event table** (`encounterEventTable.ts`). `EncounterEvent` is the structural facts every System has: `ACTION`
  (whether it makes an attack roll or casts a spell, and whether it is aimed at an enemy), `ATTACKED` (melee or not, from the attack's classification, never its distance), `HIT`, `TEST`
  (`CHECK` or `SAVE`, with its ability by code or definition id, or none), `DAMAGED` (`AFTER` it lands: damager,
  damage types, dispositions; `BEFORE` it lands: the current hit points it takes the holder from and to), `HIT_POINTS_REGAINED`, `INCAPACITATED` (of the holder or of named sources), `CONDITION_HELD`,
  `ITEM_RELEASED`, `ACTION_USED_ON_HOLDER`, `IDLE_TURN`, `MOVED`, `AREA_LEFT` (the zone left), the lifetime events
  (QUALITY-14.1) `TURN_BOUNDARY` (the stage of a turn the effect counts on), `SEPARATED` (the feet measured from a
  source) and `REST` (short or long), `SOURCE_DEPARTED`, `CAMPAIGN_CLOCK` and `CONCENTRATION_STARTED` (QUALITY-14.T1b,
  below), and the events a reaction answers:
  `TURN_STARTED` and `SAVE_FAILED` (a rule definition's failed save), which with `DEFEATED` raise actions (below),
  `HIT_BY_ATTACK` (melee or not, attacker seen or not, the damage types the hit deals), `SPELL_CAST_BY_OTHER` and
  `TARGETED_BY_CAST` (with the spell cast), and the events an intercept answers before they resolve: the `BEFORE`-phase
  `DAMAGED`, `KILLED` (an outright kill) and `HARMFUL_ACTION_AIMED` (an attack or harmful spell, by an attacker of a
  Creature type or a Character). `EncounterEventSubscription`
  is what a hook listens for, with its filters; `EncounterEffectHook` is what it does when met (`END`, `REPEAT_SAVE`
  with its trigger, or `COUNT_DOWN`). Ending and consuming are the same hook: the effect is gone, restored by the same receipt.
  `COUNT_DOWN` is structural, not vocabulary: `effectHooks` gives it to every effect whose expiration is `TICKS`,
  subscribed to the `TURN_BOUNDARY` of its `decrementStage`, so no System authors the count.
  `EncounterReactionHook` is the reaction an event offers, by the event and the authored trigger it met.
- **Event vocabulary** (System capability `event-vocabulary`, `EventVocabularyCapabilityAdapter`, registered through
  `createSystemCapabilityRegistry` in `platformPolicyModules.ts`). The System maps its authored codes to subscriptions:
  the 5e adapter (`systems/dnd5e/eventVocabulary.ts`) reads `recurrence.endTriggers` (a `LIFECYCLE` trigger's code maps through the lifecycle table: `ON_ATTACKED` is
  `ATTACKED`, `ON_SAVING_THROW` is `TEST SAVE` over `SAVING_THROW_MODIFIER` grants, and so on; its `timing`, `CONSUME` or
  `END`, decides which list the code must come from and which grant filters apply, and both subscribe one `END` hook),
  `endOnConditionIds` and `repeatTriggers`. Each effect is read through the System its frozen graph was compiled for
  (`frozenGraph.source.gameSystemId`), fail-closed. The `LIFECYCLE_EVENTS` table (`systems/dnd5e/lifecycleVocabulary.ts`, in the authoring-loadable vocabulary seam) is the one source of the
  lifecycle codes: the `effectConsumeEvent` and `effectEndEvent` vocabulary lists (with a `grantable` flag for the events a
  timed grant may carry) and the hook subscriptions both derive from it, and `actionTrait` lists the traits an
  `ACTION_TRAIT` end trigger (`{ event, trait, against }`) may name (`ATTACK_ROLL`, `SPELL_CAST`), each bound to the ACTION
  fact the Encounter raises. The schema validates the shape of these codes only; the structural trigger shapes stay
  neutral. Effects of both definition versions subscribe.
- **Discovery** (`discoverEncounterEventHooks` in `encounterEventHooks.ts`) is the one entry point: given a holder's
  effects and the events raised on it, it returns the effects ended (held order, each once however many events it
  meets: a spell attack is an attack roll and a cast), the effects whose save repeats with the first trigger met, and
  the passive damage grants a `DAMAGED` event of their types meets. `endSubscriptions` (`effectHooks.ts`, which reads
  the vocabulary and stays clear of Encounter rules for the browser, ADR 0036 S6) reads an effect's end subscriptions
  where a caller only asks what it listens for (`stateBoundGrants`, the zones `leavingAreaHolds` lists).
  **One lifetime model (QUALITY-14.1):** every ending is an event raised through discovery. A met `COUNT_DOWN` ends an
  effect on its last tick and otherwise returns it in `countedDown` with one tick fewer; the caller chooses whose
  boundary it is (the anchor and liveness rules stay with `planEncounterGrantTicks` and the turn-effect kernel, whose
  `turnBoundaryCount` its persistence fold re-reads). The post-commit sweep (`encounterEndedRelationships`) raises the
  measured distance as `SEPARATED` and an unable source as `INCAPACITATED` on each relationship hold, passed as
  `relationshipHolds` (the sealed reach is the subscription), and `SEPARATED` on each effect for its authored
  `beyondFeet`; an effect linked to a broken hold or bond ends with it (D172). A rest is raised by the Sheet
  (`activeEffectEndsOnRest` in `character/sheetRestEndedEffects.ts`, server only since discovery is Encounter rules, raises
  `REST` on each held effect), and a departure from a zone by `endsOnLeavingZone` (`AREA_LEFT`, met only by the effect that
  zone holds). Three more events complete the set (QUALITY-14.T1b): `SOURCE_DEPARTED` (an actor leaves the Run:
  `planDepartedSourceGrantRemovals`), `CAMPAIGN_CLOCK` (the clock reaches a carried-over effect's expiry:
  `expiredCampaignClockEffects` and the expiring half of `planResumedCarriedEffects`, which still computes the rounds of an
  effect it keeps) and `CONCENTRATION_STARTED` (a Character begins a Concentration, ending the carried effects stamped with
  them: `planConcentrationCarriedGrantEnds`). Their hooks, and the `REST` hook of a scalar or hit-point-maximum reduction
  (recovered by the rest kinds `getRestRecoveryTriggers` names, or by a long rest for a `LONG_REST` tag), are structural
  like `COUNT_DOWN`: `effectHooks` derives them from the stored effect, so no System authors them, and each is met by the
  state the effect already stores (its source, its `expiresAtCampaignMinute`, its Concentration stamp). Every ending now
  raises an event; none is a direct call.
  `effectEventScope` (whose events and turn an effect meets), `damageTriggerMet` and `damagerOnSourceSide` live here too.
  Given the holder's `reactions` too, it returns the reactions the events offer, in held order, each once with the first
  hook met. A reaction's authored `reactionTrigger` is its subscription, already structural, so no vocabulary reads it:
  `ATTACKED_SELF` meets a hit its qualifiers admit (melee or ranged, weapon only, attacker seen), `DAMAGE_TAKEN` a hit dealing a type it
  names (it names the types that triggered it), `SPELL_CAST` another's cast when the reaction cancels it, and
  `TARGETED_SELF` being chosen by a cast of a listed spell (any, unlisted). The holder's reactions are listed by
  `encounterReactors.ts` (a Creature's feature actions, a Character's actions and castable spells), and whether one is
  affordable is decided when the Worker prepares it. A `MOVEMENT` reaction meets no event here: the movement path
  discovers it from the reach a mover passes (`encounterMovementReaction*`).
  The trigger registry (`REACTION_TRIGGERS` in `events/reactionTriggers.ts`, QUALITY-6) is the one list of triggers:
  a row per `reactionTrigger` kind names its moment (the Encounter event that announces it) and how a reaction to it
  resumes its parent (`CANCEL`, `REBIND_TEST`, `ADJUST_ROLL` or `NOTHING`; a cancel or roll adjustment names the
  reaction-only outcome that carries it). Discovery reads a trigger's moment and required outcome from its row, and
  the 5e compiler accepts a `REACTION` activation whose trigger has a row and a reaction-only outcome only on the
  trigger whose row names it, so neither keeps a per-trigger list. `ATTACK_ON_OTHER` answers `ATTACK_AIMED_AT_OTHER` (the holder sees the attacker
  when the trigger requires sight, the attack's target is within `targetWithinFeet` of the holder, the holder has
  `holderEquippedCategory` equipped) and `ATTACK_RESOLVED_ON_SELF` answers `ATTACK_RESOLVED_ON_HOLDER`
  (QUALITY-7.T1). `DAMAGED_BY_CREATURE` answers `HOLDER_DAMAGED_BY_CREATURE` (RULES-8): the holder sees the
  damaging creature when the trigger requires sight, and that creature is within `damagerWithinFeet` of the
  holder when the trigger names a distance; it resumes nothing and its reaction targets the damaging creature.
  The same planner raises it, after an action whose damage reached the holder (`damageRowHits`), whether the
  action named one creature or reached several (a point area, a chosen list, a list of rays; one offer a holder);
  the SRD Hellish Rebuke is its first consumer
  ([ADR 0044](../adr/0044-spell-casting-time-stated-once.md)). The action planner raises `ATTACK_RESOLVED_ON_HOLDER` once an attack has settled (each kept ray of a list is one), and the
  offer is answered and run as the post-commit reaction offer ([persistence](persistence.md)); the SRD Hunter's
  Giant Killer is its first consumer, authored from core options (a Large or larger attacker within 5 feet, seen,
  a bare Feature weapon attack paired with each wielded weapon) with no pending record or timer of its own
  (SPELLS-31.T4k1c, D217). Its optional `attackRange` (`MELEE` or `RANGED`, the same check `ATTACKED_SELF` uses)
  admits only that kind of attack, read from the attack's source; the SRD Hunter's Stand Against the Tide answers a
  missed melee attack this way and hands the redirected attack to the GM (QUALITY-15.T3p, D217). Falling has no
  trigger: the engine raises no fall event. Transitional: `MOVEMENT` has a null moment because the movement path still discovers a `MOVEMENT` reaction itself
  (QUALITY-9). Target: every row names a moment and the one shared offer serves them all.
  Given `zones` (RULES-2.T5d), it returns the zones a creature's contact event sets off, in the order given. A zone's
  persisted `triggerModes`, `turnTriggers` and `retaliatesMeleeHits` are its subscription: `ZONE_MOVEMENT` (`ENTER`,
  `EXIT` or `CROSS`) meets a zone with that trigger mode, `ZONE_TURN` (`START_OF_TURN`, `END_OF_TURN`,
  `START_OF_SOURCE_TURN`) a zone with that turn trigger, and `ZONE_SOURCE_MELEE_HIT` a retaliating zone. The System's
  vocabulary compiles the authored `interactionKinds` into that subscription (`zoneSubscription`; 5e:
  `ENTER_SPACE`, `LEAVE_SPACE`, `MOVE_ACROSS`, `ENTER_OR_PASS_THROUGH`, `START_TURN_IN_SPACE`, `END_TURN_IN_SPACE`,
  `START_OF_SOURCE_TURN`, `MELEE_HIT_ON_SOURCE`); a held condition that ends on leaving the area adds `EXIT` in the 5e
  zone compiler. The shared Scene collectors (`collectSpatial*Candidates`) report contact facts only, whatever a zone
  subscribes to; `encounterZoneContacts.ts` (`zoneMovementContacts`, `zoneTurnContacts`,
  `zoneMeleeRetaliationContacts`) composes them with discovery, and every raise site (movement settlement and its
  held-condition release distances, forced movement in the Worker, turn-boundary zones, melee retaliation) calls it.
  Given the holder's `damageInterceptions` and `incomingGates`, it returns the intercepts the events meet before they
  resolve, in the order given (spend order); an intercept's authored payload is its subscription. A damage interception
  (`DAMAGE_INTERCEPTION`, Death Ward) meets a `BEFORE` `DAMAGED` taking its holder from above 0 hit points to 0, and a
  `KILLED` when it negates kills: `hitPointsAfterDamage` and `killInterception` (`encounterDamageInterception.ts`)
  ask discovery, and both the planner (`applyDamageInterceptions`) and the fold that validates it call them, so a
  filter added to the subscription reaches both. The `BEFORE` `DAMAGED` event carries the whole blow (`damageTaken`,
  `damageTypeId`, `critical`), and a damage interception may filter on it (SPELLS-33.T4i2a): `excludes` (damage types
  and critical hits it does not meet) and `maxDamageTaken`. Its optional `save` (ability, DC `base` plus the damage
  taken when `plusDamageTaken`, plus `plusPerChargeUsed` per charge already used) is spent on a pass, or on every
  attempt when `spendsUseOnFailure` (SPELLS-31.T5f3; the receipt marks a spent failure `spent`), with the die on the interception itself (`saveRoll`,
  `{ rawDie, addedTotal }`): the Worker rolls it once per target before any blow lands (`withInterceptionSaveRolls`,
  the holder's saving throw and roll mode; a room commit replays the recorded one with
  `withRecordedInterceptionSaveRolls`). A failure lets the blow meet the next interception, and a missing die is an
  `EncounterValidationError`. The DAMAGE receipt records every save asked as `interceptionSaves`; the fold recomputes
  them and refuses a mismatch. A Creature's feature holds interceptions too (SPELLS-33.T4i2b): its passive
  `DAMAGE_INTERCEPTION` feature grants fold through the creature grant fold and `featureHeldDamageInterceptions` lists
  them beside the effect-held ones (`buildMovementTarget`). A feature with a limited-use charge (Wereboar Relentless)
  is held only while the charge has one left; the intercepted blow spends it (`interceptionCharge` on the DAMAGE or
  KILL_NEGATED application, recomputed by the fold), `withInterceptionChargesSpent` writes it on the plan's actor,
  rest recovery resets it through `planCreatureRest`, and `actionRevert` restores it. A feature with no charge (Undead
  Fortitude) is held every time. A Character's feature holds them the same way (SPELLS-31.T5f3, Relentless Rage):
  `characterHeldDamageInterceptions` lists the policy output's authored `DAMAGE_INTERCEPTION` grants, gated by
  `HOLDER_ACTIVE_EFFECT` on the Character's active effects, with the charge read from the feature's resolved Sheet
  pool. The plan writes the spend to that pool's `resourceUsage` row (a derived id, refused when the pool moved
  since listing), the receipt's `interceptionCharge.poolId` names the pool, and `actionRevert` restores the row's
  uses. Known limits: a condition that fails the save outright and added save dice are not read. An incoming gate (`INCOMING_ATTACK_GATE`, Sanctuary)
  meets a `HARMFUL_ACTION_AIMED` by an attacker of a listed type: `heldIncomingGate` lists the wards the attacker has not
  passed and asks discovery which one it meets. Counter and targeted-self windows are reactions to
  `SPELL_CAST_BY_OTHER` and `TARGETED_BY_CAST` above; a retarget stays the gate's failure pause.
- **Damage mirror** (SPELLS-4.T2n4, D181/D184; `encounterDamageMirror.ts`; Worker: `roomDamageMirrorCollector.ts`,
  `roomDamageMirror.ts`). A `DAMAGE_MIRROR` `ENABLE` grant on a holder passes the damage the holder took, after the
  holder's own defenses, to the effect's source (Warding Bond). `heldDamageMirrors` lists the holder's mirrors,
  `pendingDamageMirrors` filters a receipt's applications (never `mirrored`, never zero, never to the holder itself) and
  `damageMirrorMechanicsBatch` builds the source's DAMAGE batch (derived command id, phase `DAMAGE_MIRROR`, each
  application marked `mirrored`, so it is never mirrored again; the source's own defenses apply as ordinary damage). The
  room collects a holder's pending mirrors when it persists the holder's batch and settles them as one post-settlement
  step (`settleDamageMirrors`) in the same transaction, from the two commit seams: the room's after-commit step
  (`settleRoomEncounterAfterCommit`, before and after the roots it raises; see
  [live sessions](live-sessions.md#encounter-commands)) and the voluntary Scene movement callbacks. The source is read fresh, so no upstream
  copy of it is stale; `RoomEncounterStore.transact` fails a command that collected a mirror it never settled. A source
  absent from the Run, or a Run no longer ACTIVE, takes nothing. A mirror that landed marks the root `damageMirrored`,
  and undo of that root is a typed refusal (it can't give the source its damage back). Distance and source-at-0-hp are
  authored end triggers (`SEPARATED` with `beyondFeet`, raised as an event by the post-commit relationship sweep
  `encounterEndedRelationships`; `INCAPACITATED` of the `SOURCE`), so separation ends the whole effect. Known limits:
  mirrored damage applies hit points and defeat only (no concentration check or damage-ended effect on the source), and
  a voluntary move's undo transitions omit the mirror's change.
- **Maintenance link** (RULES-2.T8; System capability `maintenance-link`, `MaintenanceLinkCapabilityAdapter`). Concentration
  is a neutral link keyed by the System's `maintenanceDefinitionId`; the 5e adapter (`systems/dnd5e/concentrationPolicy.ts`)
  supplies `MaintenanceLinkHook`s in priority order: `BREAK` on `DEFEATED`, `INCAPACITATED` of the holder or
  `MAINTENANCE_BARRED` (a held casting lock), each naming its persisted end reason, and `SAVE` on any `DAMAGED`. Discovery
  returns `maintenanceBreakReason` (the first break met) and `maintenanceSaveHits` (the indexes of the `DAMAGED` event's
  hits that owe a save). `DAMAGED(AFTER)` names its `holderActorId` and carries `hits` (one per damage source: damager
  and every damage type it dealt). Both stages name a hit's types alike (D220, QUALITY-14.T2e2a): each type its source
  dealt, so a typed trigger or grant subscription is met when any of them is listed. The chain reads them from the damage-save application, whose `damageTypeIds` keeps every type of its
  source in first-dealt order; a save's trigger card names a type only when its source dealt one. Both stages
  also count a hit alike (QUALITY-14.T2e2b): a `DAMAGE` row hits when `damageRowHits` holds (D132,
  `resolvedAmount > 0`, schema `shared/ruleExecutionMechanics`), so a blow that an interception (Death Ward) kept
  off hit points still ends a damage-ended effect and owes the chain's saves, and the
  chain's `appliedAmount` is the damage taken (the hitting rows' `resolvedAmount`), which the Concentration DC
  reads. The movement interrupt and its pending-context validation, and the damage-types-since-turn-start
  record, read the same predicate. So does spatial settlement (`spatialDamageReached`, QUALITY-14.T2e2f6): a
  movement contact, a melee retaliation or a turn zone settles a creature its damage reached even when that left
  its state as it was, so the ward spends and the damage raises; the plan names its `settle` mode
  (`CHANGED_OR_DAMAGED` for contacts, `EVERY_TARGET` for a turn boundary), and the movement persistence and the
  spatial result validator settle the same creatures. Each stage raises it once per command and holder (QUALITY-14.T2). The ends stage
  (`targetEndedEffects`) raises it once per holder: a move's zone contacts through `damageBySource`, and a list or
  area that names a creature again (darts, rays, beams) at that creature's first outcome, with a hit per entry, its
  later outcomes raising none (QUALITY-14.T2e). A turn's effects stay one raise per effect execution, since each
  settles on its own and may pause between them (D132 amendment). That raise's discovery is the holder's damaged
  discovery (`repeatSaveEffects`: the held effects it found owing a repeat save, less those it ended), and
  `planDamageSaveChain` consumes it (current, QUALITY-14.T2e2b3, D220): it pairs each discovered effect with each
  damage hit through `damagedHitRepeatTrigger` instead of raising the effects' event again, and reads the System's
  Concentration checks (`maintenanceSaveHits`) and massive-damage saves beside it. The room's action and area roots
  carry their ends stage's discovery (`planNativeLiveConcentration`'s `repeatSaves.discovered`), less what the rest
  of the command released; their persistence re-derives it once per holder from the committed rows
  (`committedDamagedDiscovery`: the effects still held, less those the command placed; D220 amendment), which equals it
  because the command's ends are deleted there, and `damagedHolderDiscoveryAgreement.test.ts` proves the two agree. Melee retaliation's attacker carries its zones'
  ends stage discovery too (`spatialDamageEnds`, through the retaliation settlement's `repeatSaveEffects`), and its
  settlement reads the attacker's effects after that stage. A turn root carries its own discovery (current,
  QUALITY-14.T2e2f2, D220, D132 amendment): `prepareEncounterTurn`'s `damagedDiscovery` joins
  (`joinDamagedDiscoveries`), in turn order, each turn-effect execution's raise per holder (an executed effect is
  settled, so it ends nothing but still owes the saves the raise finds), each turn-zone execution's raise per caught
  holder (`spatialDamageEndsPerExecution`, QUALITY-14.T2e2f4: overlapping zones settle in the holder's one
  mechanics batch, but each zone's damage raises on its own, the room and its commit alike), and each Legendary Action's raise per holder, less the effects a later stage ended. A Legendary Action is
  its own command, so the answer that commits the turn re-derives an earlier window from its retained dice; the
  incoming creature's refreshes run once, as their own stage (`refreshIncomingTurnActors`), not by replaying the
  windows. The room's turn chain holds the turn zones' damage in the persistence order (outgoing effects and zones,
  Legendary Actions, incoming effects and zones), and every damaged holder of a room root carries its discovery:
  `planNativeLiveConcentration` refuses one without. A zone's hit names the zone's
  source as its damager in the chain (`meleeRetaliationDamage`, `zoneEffectDamage`), as the ends stage does, in the
  room and in persistence. A Cleaving step's target carries its own ends stage's discovery (current,
  QUALITY-14.T2e2f1): `cleavingDamageEnds` raises the carried damage once, with no attack roll and the Cleaving
  source as the damager, so it ends what the damage meets (Sleep's unconsciousness), releases it in the step's
  mechanics batch and gives the target's passive damage grants; persistence calls it again over the target's
  stored effects, applies the same releases, refuses a transition that differs, and deletes the ended effects
  and creates the grants before binding the chain. A resumed chain never re-derives the discovery (current, QUALITY-14.T2e2c, D220): the room
  reads the chain sealed on its damage-save context (the answered check, then `context.remaining`), since the
  projection already holds what the chain's earlier saves changed, and a resumed context keeps the sealed
  `repeatSaveDamagerActorId`. A Concentration a check or an end lost drops its own later checks and the repeat saves
  of the effects it maintained (`damageSaveApplicationsAfterConcentrationEnd`, on the cleanup's
  `removedDependentEffectIds`), in the room, movement, the result's successor and both persistence paths, so the
  sealed tail is exactly what the pre-command discovery still owes. Persistence binds each root's chain against
  the discovery it already holds (current, QUALITY-14.T2e2f3, D220 amendment): `bindEncounterDamageSaveChain`'s
  `discovery` is either `RAISED`, the raises the turn, Cleaving and movement persistence re-ran in their ends checks
  (a turn joins its stages' raises in turn order; a movement massive-damage save reads its contact's one raise),
  filtered to the effects the holder still holds and refusing a damaged holder with no raise, or `COMMITTED`, the
  action's and area's one re-derivation per holder. `encounterConcentrationEndReason` raises
  one event, short-circuiting in that order. The adapter also owns the Constitution ability, the DC formula and the
  holder's save facts; callers pass the Run's `gameSystemId`, fail-closed. Gate DCs, holder save rows and added saving-throw
  dice read the `saving-throw` capability (`SavingThrowCapabilityAdapter`), ability codes and modifiers the `ability-score`
  one, so no Concentration or incoming-gate importer reaches into `systems/dnd5e`.
- **Raised actions** (current, QUALITY-11.T1b). An action the rules run by themselves is a subscription too:
  `EncounterRaiseActionHook` (`hook: 'RAISE_ACTION'`) subscribes an action to `DEFEATED`, `TURN_STARTED` or
  `SAVE_FAILED` (the failed save of one rule definition, by id, version and checksum). The System's vocabulary binds
  its authored passive trigger codes to those events (`raiseActionHook(triggerCode)`; 5e: `HP_ZERO` is `DEFEATED`,
  `START_OF_TURN` is `TURN_STARTED`, any other code is null and stays an ordinary passive). Feature discovery
  (`discoverEncounterFeatureActions`) returns a Creature's bound passives as `raisedActions`, each with its hook, and
  normalizes the action by the event bound, never by the code; `encounterRuleRaisedActions`
  (`encounterMassiveDamage.ts`) returns the action an active rule raises on its failed save, pinned to the Run's rule
  definition. Given `raisedActions` and the events, `discoverEncounterEventHooks` returns the ones raised, in the
  order given. Every consumer asks it: the room's three raise modules (`roomEncounterHpZeroTriggers.ts`,
  `roomEncounterStartOfTurnTriggers.ts`, `roomEncounterRuleTriggers.ts`, which raises the `SAVE_FAILED` event a rule
  receipt records, `ruleSaveFailedEvent`), the RULE arm of the SYSTEM admission, and action admission, which refuses
  a submitted action that names any raised action. A new raised trigger is a vocabulary row plus the site that
  raises its event. The delegated Legendary Action is not a raised action: it stays a subscriber of the Run's
  delegation state (`roomEncounterDelegatedLegendaryAction.ts`), because a recorded choice, not an event, raises it.
  Known limit: the SYSTEM admission proves an HP-zero or START_OF_TURN child by its parent command and the holder's
  state, and the action it names by source resolution, not by a second discovery.

**One dispatch per event** means one subscription-reading dispatch per event kind, not one raise site. Callers state
facts (`{ kind: 'TEST', test: 'CHECK', ability: { code } }`) and discovery decides what fires; the release helpers in
`encounterEndedEffectRelease.ts` (`actionEndedEffects`, `targetEndedEffects`, `attackHitEndedEffects`,
`savingThrowSpentEffects`, `moveEndHolds`, `actionUsedOnHolderEndedEffects`) and the holder-state readers in
`encounterGrantLifetimes.ts` build events and call it. The raise sites stay where the pipelines commit: `DAMAGED` is
still raised from its seven damage-commit roots (Worker rules, area rules, Legendary action, turn effect state, spatial
damage ends, movement reaction effects, turn resources), since funnelling them into one damage-commit root is an
envelope change outside T5. The `BEFORE`-phase `DAMAGED` and `KILLED` are raised where a batch plans and folds its
damage, and `HARMFUL_ACTION_AIMED` where the incoming gate is decided. Zone contact events are raised per contact
where the Scene geometry reports it (`encounterZoneContacts.ts`).

### Turning a failed save into a success (current, D104, D245, RULES-9.T4a, T11)

A creature has the choice when something it holds grants the `FAILED_SAVE_SUCCESS` `ENABLE` modifier with
Global scope and has a use left. A Creature's source is its Feature, with that Feature's charge. A Character's
is a class, race or background Feature, a chosen Feature option, a feat or an item, each with its own Sheet
pool; an item's Feature may spend the item's charges. `failedSaveSuccessUses` lists every source whose
restrictions hold for the holder now and for the effect the save is against, so several sources are offered
together and the holder picks one. `discoverEncounterFailedSaveChoiceCandidate` runs the choice under the
lifecycle its System publishes (`failedSaveSuccessLifecycleDefinitionId` on the Legendary policy adapter). No
source names a rule record, and nothing is offered when no source has a use left.

A single-target `RESOLVE_ACTION` TEST that ends `ON_SAVE_FAIL` holds the action before its OUTCOME. A hit
whose follow-up save fails (the OUTCOME's `nested-save-d20`) holds it after that OUTCOME is computed and before
anything is applied; the offer then keeps the follow-up d20 and the dice already rolled (`followUp`). The
`ENCOUNTER_ACTION` pending context keeps a sealed `FAILED_SAVE_CHOICE` pause with the creature as roller, so its
player or the GM answers `DECLINE` or `OPTION`, and nothing is spent while it waits.

On `USE` the save counts as a success everywhere its result matters: the OUTCOME continues on the success
branch, or, for a follow-up save, runs again with that save forced and the same dice. The use is spent with the
action: a Creature's charge as `targetFeatureResourceConsumption`, a Character's Sheet pool as
`targetPoolConsumption`. GM undo returns either. The stored `d20` keeps the path it rolled; whatever reads the
result of a completed action (its lasting effects, immunities and zones) reads `settledD20`, which
`actionComplete` alone derives with the success. A target that answered for an action is not asked again in it.

The prompt names the save's ability (`saveAbility`, the System's code; null for a death save) beside the offered
sources, each with its label and uses left. An answer whose picked use was gone by then says so once, to the
member who answered: `failedSaveUseGone` on the Encounter command result is the name of that use.

Waiting never strands the action. The offered pools are left out of the target's staleness check. If the picked
source was emptied meanwhile, the answer settles as `UNAVAILABLE`, the failure stands and the action completes.
Any other change to the target (Hit Points, effects) makes the answer stale: it is refused, the action stays
pending and the GM can cancel it.

Publication refuses a grant that play would never offer (the System's `failedSavePublication` capability): one with no uses of its
own, one an effect applies, one outside the Global scope, one on a Creature or item Feature option, and one
whose restriction a failed save cannot read, such as the attacking weapon. The rule reads restrictions through
the same normalizer as play.

The save of a held effect at a turn's start or end, and of a zone at a turn's edge or as a creature walks
through it, offers the same choice. `advanceEffect` (`encounterEffectAdvance.ts`) stops after the failed d20 and
before any of the failure's dice, automatic ones included. The waiting candidate keeps the save's policy and d20
and a `failedSaveChoice`: its pin, and no decision yet. The answer runs the save again from its start on the same
faces, as it failed or with that ability forced to succeed, and the settled execution keeps the decision, so a
replay and the commit read the same result. Uses are counted on the creature as it is now plus those its earlier
saves in the same turn or move took (`failedSaveSpendsOf`). They are spent when the turn commits, or with the
contacts a move settles: a Character's as `characterFailedSaveSpends` of its mechanics batch, a Creature's through
`settleCreatureFailedSaveSpends`. While a decision waits, the turn or move is planned with the Character as it was
offered its pools (`encounterOfferedCharacters`), so a use spent elsewhere leaves the answer valid.

The saves an action's, an area's, a turn's or a walk's damage asks for (Concentration, an effect's repeat save, massive
damage) offer it too. The save's occurrence then pends with `heldDamageSave` on its snapshot: the d20 as it was
rolled, with every die a window added, and the pin. The answer settles the save on that d20. A use makes its
outcome `SAVE_SUCCESS` while the graph keeps the failed roll, is spent by the same commit
(`settleFailedDamageSaveSpend`), which advances the Run, and is recorded as the output's `failedSaveChoice`,
which GM undo reads to give it back. `settleFailedDamageSave` holds and answers the save for all of them; a
walk also counts the uses its command already took (`moveFailedSaveSpendsOf`) and re-pins the contacts ahead to
the Sheet as the answer left it.

A dying Character's turn-start death save offers it as well: the pending context keeps the failed die and the pin as
`held`. A use gives one plain success (`deathSavesAfterRoll`), never a natural 20's hit point, and replaces both
failures of a natural 1; it raises no failed-death-save consequence. It is spent with the save's own batch, and the
saves the turn start asks for afterwards count it (`turnRootFailedSaves`).

The save a turn-end Legendary Action asks for, its TEST or a hit's follow-up, holds that action like any other: the
evidence context keeps the offer and then the decision as `failedSave`, and the executed window records it as
`failedSaveChoice`, which a later window's replay follows instead of asking again.

Not covered: a zone a creature is pushed
into by an action, and the zone around a creature it strikes, which settle inside that action on automatic dice;
the saves that keep a creature at 1 Hit Point or test its morale (see
[future enhancements](../roadmap/future-enhancements.md)); and a save rolled on the Sheet outside an Encounter,
which raises no prompt. The decision is [D104](../releases/v0.1.0-decisions.md).

### Reaction to a hit (current, REACTION-4.T1)

A reaction authored with `reactionTrigger: { kind: 'ATTACKED_SELF' }` (Shield) is offered to the attacked
creature when a single-target `RESOLVE_ACTION` TEST resolves `ON_HIT` or `ON_CRIT`, before the OUTCOME. The
`ENCOUNTER_ACTION` pending context keeps a sealed `CAST_REACTION` pause (kind `HIT_BY_ATTACK`) with the
creature as roller; nothing is spent while it waits and the Scene is held (D26, text "Waiting on a reaction
decision"). The answer is `DECLINE` or `OPTION`, read as the `REACTION_CHOICE` summary. A use runs the chosen
reaction as its holder's own child action (D219, see "DAMAGE_TAKEN" below and "The hit a child answers" in
[persistence](persistence.md)), which spends its own slot and reaction and creates its own effect; the attack then
rebuilds its TEST from the roll the offer keeps, bound again to the target as the child left it. The inline
settlement that once ran the reaction inside the attack (the `REACTION` pause, its adjusted binding and audit,
and the batch's `reaction` receipt) was deleted by QUALITY-8.T1d3.

Order on one attack: TEST, then the reaction choice (`ON_HIT`/`ON_CRIT` only), then the OUTCOME. It cannot
meet the failed-save choice on the same TEST: that choice exists only for `ON_SAVE_FAIL` and a TEST has
either an attack path or a save path. A hit's follow-up save may raise the choice later, from its OUTCOME.
A defeated reactor (D63), a spent allowance, an Unconscious Character and a `REACTION_COUNT SET_VALUE 0`
grant (D99) all drop the offer through the same discovery as an action. Every eligible reaction is offered
as a menu (a reactor has one reaction a round, so one choice), and a reaction taken as an action is refused (`REACTION_TRIGGER_ONLY`) on
every action path (single-target and area) through `refuseActionOutsideItsWindow`, the one admission point it
shares with `LEGENDARY_WINDOW_ONLY` (which exempts the rule-raised root of a delegated Legendary area option, D197). Resume admission accepts any option the offer carries
(`offeredDecisionOptionIds`) and refuses one it does not as stale. Settlement answers the reaction whose use
option was chosen (`chosenEncounterReaction`; a decline answers the innermost), and the Worker re-discovers
that reaction by its `actionId`, so a non-first offered reaction is the one settled. The pending summary lists every offered option (`REACTION_CHOICE.options`, 1 to 8) and the Decision drawer shows a
button for each; every pin names the same reactor.
Decision: D26 is extended to hold the Scene for a pending reaction decision.

#### Creature reactors and `ATTACKED_SELF` qualifiers (current, SPELLS-33.T4k1)

A Creature reactor is discovered the same way (`encounterReactorCandidates`): its reactions are the
`REACTION`-activated actions its own turn reads through `discoverEncounterFeatureActions`, and its controller
(the GM unless a player controls it) answers the choice. Its pin and candidate carry no Character
(`characterId`/`characterStreamVersion` both null), and the receipt is the `ENCOUNTER_ACTOR_MECHANICS_BATCH`
`reaction` (`encounterActorReactionReceiptDtoSchema`: the reactor's allowance and effects, no slot); commit
checks the reactor is the batch target, and undo restores the allowance as for a Character. A Creature reaction
that spends a feature resource is not offered yet.

`ATTACKED_SELF` takes three optional qualifiers: `attackRange: 'MELEE'` admits only a hit whose trigger is an
installed melee attack trigger (`isInstalledMeleeAttackTrigger`) and `'RANGED'` only one whose trigger is not;
`weaponOnly` admits only a hit whose trigger is not an installed spell attack trigger (`isInstalledSpellAttackTrigger`,
the event's `weapon`); and `requiresSight` only a hit whose attacker the reactor sees, read from the attack's
perception (`attackSight.actual.targetSeesAttacker`). Deflect Missiles (SPELLS-31.T5b) is authored `RANGED` and
`weaponOnly`, and grants an `INCOMING_DAMAGE` REDUCE that the answered attack's OUTCOME takes off its primary damage. Parry is authored
with both (`parryReaction` in the SRD creature data) and grants an `ARMOR_CLASS` bonus whose lifecycle is
consumed `ON_ATTACKED`. Such an effect counts against the answered attack's TEST and is never kept when that
action makes an attack roll (its `ATTACKED` end subscription, `endSubscriptions`), so the receipt's `activeEffectTransitions`
is empty and the next attack sees the original Armor Class. Shield, whose effect lasts the round, is kept as
before.

#### `SPELL_CAST` (current, REACTION-4.T3b-2; D126)

`reactionTrigger: { kind: 'SPELL_CAST' }` binds a reaction to a creature casting a spell (Counterspell). The
`CANCEL_TRIGGERING_EVENT` outcome compiles to `dnd5e.cancel-triggering-event-proposal`, a target-only proposal
that stores nothing; `executionCancelsTriggeringEvent` reads it from the committed trace, as
`executionAddsSpeedToMovement` does.

Before a Character's single-target spell cast runs its graph, the Worker (`nativeEncounterCastReaction.ts`) asks
event-hook discovery (a `SPELL_CAST_BY_OTHER` event, see "Event hooks") which other Characters hold a reaction for it, keeps those whose own invocation range
reaches the caster on the Scene and that the reactor can afford, and
holds the cast in a `CAST_REACTION` pause (`REACTION_CHOICE` to the reactor). Declining records the reactor
and the cast proceeds; using the reaction commits a countered cast (`persistEncounterCounteredCastCommit`): the
caster's slot and action and the reactor's slot and reaction are spent, nothing else is applied, and no
Concentration starts. Undo restores both creatures. Character ACTORS-target and area casts hold the same
`CAST_REACTION` pause (REACTION-4.T3e-a): the pause is a KERNEL_EVIDENCE `ENCOUNTER_ACTION` occurrence on the area root,
each answer replays the root command, and the next transition (area pending, area commit or countered cast) continues
that occurrence.

**One Worker per-target outcome planner (QUALITY-13.T2c, current).** `planNativeActionTargetOutcome`
(`apps/session-worker/src/nativeActionTargetOutcome.ts`) plans what one target's outcome leaves on it, for the
single-target commit (`nativeEncounterRules.ts`) and for every kept entry of an area commit (`planAreaOutcomes`):
the effects the damage ended, the effect records the outcome creates (state, recurring, riders, the reaction
effect, grants), the mechanics batch, the target's Legendary Resistance charge and its spent reaction, and the
effect transitions the stored execution records. Callers pass only what differs by root: the grant triggers, the
source spend and releases, the maintained state and the item changes. A new per-target step is added in this
planner, never in a caller. It is not the won-check planner `planNativeTargetOutcome` described below.

**One Worker per-target advance between TEST and OUTCOME (QUALITY-13.T1c2a, current).** `advanceNativeActionTarget`
(`apps/session-worker/src/nativeActionTargetAdvance.ts`) runs one target's graphs and what sits between its two
phases: the target's Legendary Resistance, its reaction to a hit and the attacker's on-hit rider. It settles the
answer a response carries, replays and proves a decision an earlier answer kept, and returns the execution, the
resistance and reaction records, the used reaction's effect and cost, and the chosen on-hit rider. Today only the
single-target planner calls it. Target (QUALITY-13.T1c2b, after QUALITY-8.T1d and QUALITY-9.T1b3): each ray of a
chosen list calls it too; until then a ray offers no hit reaction (`advanceEncounterListAttacks`).

A Creature capability is offered a counter only when its Feature action effect sets `spellCast` (D136); a spell attack without it is never counterable. Casts made without the Scene offer no reaction.

**Counter as the holder's own action (current, QUALITY-9.T1a; area and chosen-list casts since
QUALITY-9.T1b3a; D219 amendment).** A counter chosen against a cast, whether it names one creature, a chosen
list or an area, runs as a reaction child (see persistence.md, "Reaction arm"; `advanceNativeCastReactions`
returns `CHILD`); a check it owes is the child's own incoming gate (QUALITY-9.T1b2). The child is
the holder's own cast at the caster: its commit spends the holder's slot and reaction at the choice. The room
then resumes the cast; the committed child's `cancelsTriggeringEvent` (read by the System adapter from the
child's stored execution) makes the resume commit the cast as lost (`ENCOUNTER_COUNTERED_CAST`, which records no counter of its
own), spending only the caster. A child that
did not cancel leaves its holder heard, like a decline, and the offers continue. The cast records its level
beside the child (`castLevel`, see persistence.md, "The cast a child answers"; QUALITY-9.T1b1), which is where
the child reads the DC of its check from.

**A counter of a counter (current, QUALITY-9.T1c2 and T1b3a; D219).** Every counter chosen against
a cast runs as a child, whoever else could counter it, and the child's own cast pause offers that
cast to counters like any cast's (`createNativeCastPause`). A counter chosen there is a child of the child, so
a chain is a line of held actions, each suspended under the one that answers it; they commit innermost first,
and each resume reads only its own child. A countered counter commits as lost, which its parent's resume reads
as a child that did not cancel: an even chain leaves the cast whole and the cast goes on to offer whoever has
not answered it, and an odd chain loses it. Two rules read the held actions above the child
(`reactionAncestors`, see persistence.md, "The held actions above a child"). No creature is offered a counter
to a cast that answers its own held reaction: the holders of the reactions above the child are heard already
in each discovery of the child's pause. And a held cast has not spent its slot yet, so a creature offered a
counter while its own casts are held is counted with each of their slots spent (`projectSpellSlotSpend` over
the child's own slot and its ancestors' `castSlotKey`). The counter then runs as its holder's own action on the
slots the Character stores, where the held casts have spent nothing, so a reaction that would spend another
slot there than the offer counted (the slot a held cast owes) is not offered; the cast at the level of the slot
that is left is (`prepareReaction` in `nativeEncounterCastPause.ts`). An area or chosen-list cast
resumes from its child in `openReachCastWindow` (`nativeAreaPreparation.ts`), and goes on to its next offer, its
saves, its commit or its loss. On a chosen list the creatures a cast names are offered their own reaction
(`TARGETED_SELF`) after a counter that did not cancel it. QUALITY-9.T1c3 deleted the inline chain this
replaced (REACTION-4.T3d): the offer's `chain`, the parity resolution in `advanceNativeCastReactions`, the
countered cast's `counter` receipt with its reactor spend, and the used reaction's `check`. QUALITY-9.T1d1
moved `TARGETED_SELF` onto the same child path and deleted the spend at the offer, so no cast pause adds a
used reaction any more. QUALITY-9.T1d2 deleted the `usedReactions` field and its commit plumbing end to end.

**Currentness across a reaction child (current, QUALITY-9.T1a; widened by QUALITY-9.T1c2).** A held action's
sealed currentness checksum covers its source's and its target's facts. When a creature that reacted in the
tree of the child the action resumes from (the child's own reactor, or the reactor of a reaction committed
under it, `descendantReactorActorIds`) is the action's source or its target, that tree changed those facts
(the reaction spent, whatever the reaction applied), so that one resume is not compared with the checksum
sealed before the child (`reactedUnderAwaitedChild`, called by `planNativeLiveEncounterAction`, by the area
and chosen-list window `openReachCastWindow` for the caster and the creature its checksum sealed, and by the
persistence fence beside them); the next pause
seals the facts as the tree left them. The source matters once counters nest: the creature that counters a
counter is often the caster it was aimed at. Nothing else is
excused: the child and the resume run in one room turn, the Run moves only by the child while the action is
held (`repinReactionChildParent`), and a child that paused held the same two creatures (its own source and
target) to its own checksum until it committed. A resume from a bystander's child keeps the full comparison.

**A Scene move as a reaction child's parent (current, QUALITY-18.T1a to T2b2).** The movement reaction
pending context (`ENCOUNTER_MOVEMENT_REACTION`) accepts `reactionChildren` on its `CHOICE` phase, in the
shape the action context uses, and the persistence module reads a move as a parent (persistence.md,
"Reaction arm"). The move's history takes two entry kinds for a child, `REACTION_CHILD_RESUME` and
`REACTION_CHILD_RELEASE`, with ids from `reactionChildMoveCommandId`; the GM's void of a held child records
the release. The resume's carrier is the
`REACTION_CHILD_RESUME` resolution of `RESOLVE_RULE_OCCURRENCE`, which `liveSessionCommandDtoSchema` refuses
from a client. The outcome capability adapter gains `stopsTriggeringMovement(execution)` beside
`cancelsTriggeringEvent`: the D&D adapter (`systems/dnd5e/stopTriggeringMovement.ts`) reads the graph output
`movementInterruption` from the child's TEST phase receipt, or from its outputs when it ran no TEST. A child
whose target turned its failed save into a success (`applicationOutputs.failedSaveChoice.use`) resolved the success
path after that TEST ran, so the adapter then reads the path the trigger authors from the TEST's
movement-interruption trace and stops the move only when it is `ON_SAVE_SUCCESS` (QUALITY-18.T2b1).

QUALITY-18.T2b1 adds what the child's own action reads of the move. The action capture returns
`triggerMovement` (`{ attackOccasion, allowanceDefinitionId }`, `readReactionChildTrigger`) beside
`triggerCastLevel` and `triggerDamageTypeIds`: the occasion is the one
constant the inline path also passes (`MOVEMENT_REACTION_ATTACK_OCCASION`), and the allowance is the one the
reactor's option was offered under. The action host passes both on without a move-specific branch: the attack
preparation takes the occasion, and the action economy spends the offered allowance in place of the one the
activation binds to (`ActionEconomyInput.offeredAllowanceDefinitionId`), by that allowance's own maximum and
refresh boundary. An `EACH_TURN` allowance's consumption carries the `turnSequence` it was spent on, so settle,
allowance return and undo read and write `resources.turnUsage` for that turn
(`encounterActionEconomyUsed`, `withEncounterActionEconomyUsed`). The capture carries no contact position: a
held move's token already stands at its contact (`movementResolutionDocuments.ts` requires it), so the host's
own Scene reads judge perception, cover, flanking, proximity and light there. The one Scene read it skips is
the action's range (`evaluateEncounterActionTargetPolicy` `rangeProven`): the contact of a creature leaving
reach is the first point outside that reach, and the move's offer is what proved the reach. Two inline refusals are not
carried and are open for QUALITY-18.T3: a movement reaction that uses up a single-use item, and the blanket
single-target policy (`requireReactionTargetPolicy`); the action host applies its general rules to both.

MOVE-1.T1a charges every movement reaction child as one reaction (current). `evaluateNativeLiveActionEconomy`
replaces the source's own activation with `REACTION` 1 whenever the child carries an offered allowance, as the
delegated-attack path does, so an Action attack answering a move spends the offered allowance and never opens
or continues its holder's Attack action. Every movement source discovered today is already `REACTION`-activated,
so the rule changes no current charge. The SRD publishes one movement reaction eligibility graph and the reaction
choice graph it names as `rules-runtime-graph` reusable definitions (`source-data/src/srd/movementReaction.ts`,
in `SRD_REUSABLE_DEFINITIONS`), equal to `createDnd5eMovementReactionEligibilityDefinition` and
`createReactionChoiceDefinition` under their fixed ids. The graph serves a creature leaving reach and one entering it: the
contact already proves the stage the reaction names, and the System picks the graph (`DND5E_MOVEMENT_REACTION_ELIGIBILITY_DEFINITION_ID`), so no
authored reaction names one (RULES-9.T8).

MOVE-1.T1b binds them through one System basic reaction (D231, current). The SRD's Opportunity Attack basic
action (`SRD_BASIC_ACTION_IDS.OPPORTUNITY_ATTACK`, `actionCost` `REACTION`) authors a `MELEE_WEAPON_ATTACK` and an
`UNARMED_ATTACK` effect, each a `weaponAttack` pairing with a `MOVEMENT` `BEFORE_LEAVE_REACH` binding. The System adapter names it (`basicReactionDefinitionIds`, the D&D policy's
`DND5E_OPPORTUNITY_ATTACK_DEFINITION_ID`); `readEncounterMovementBasicReactions` reads it and the movement facts
carry it as `basicReactions`. `discoverEncounterMovementReactionSources` pairs each such effect with every
`ACTION`-activated attack of the same trigger code the reactor has and that carries no reaction trigger of its
own: a Character's attacks from equipped `EQUIPMENT` (its natural weapon is always equipped), ranged by the
compiled entry's `targetPolicy`, and a Creature's attack Features, ranged by their own invocation, skipping a
defeated Creature and Legendary Action Features. Each pairing is offered as that attack under the System's
binding, and T1a's charge spends the reaction. The turn's basic actions skip any effect bound to a reaction
trigger, so the Opportunity Attack is never offered on a turn. Nothing names a creature or weapon.

QUALITY-18.T2b2 moves the reaction itself to a child (current). A member's `OPTION` on a move's choice never
reaches the movement evaluator, which refuses it: the room records the child and runs it as the reactor's own
action (persistence.md, "A Scene move as the parent"), and the child's decoy and attack dice salt from the
child's own occurrence like any action's. The room then raises the resume as the campaign owner. The
evaluator's `CHOICE` branch (`encounterMovementActionResponse.ts`) takes `REACTION_CHILD_RESUME` only: it reads
the committed child from `MOVEMENT_INPUTS.reactionChildren`, resumes the Kernel choice with the index of the
option the child came from (the history's last `OPTION` entry), drops that timeline entry and continues the move, or ends it at `root.currentPosition` when the
child stops it (`stopsTriggeringMovement`) or the mover is at 0 Hit Points. The child changed the Run and
perhaps the Scene, so the rule service skips its frozen currentness comparison on that resume
(`resumedFromReactionChild`). QUALITY-18.T2c deleted the inline reaction engine: the `ACTION_EVIDENCE` and
`LEGENDARY_RESISTANCE_CHOICE` phases, `completedReactionExecutions`, the move receipt's `reactionExecutions`, the
`REACTION` movement settlement and its replay code. The movement pending context's phases are `SPATIAL_EVIDENCE`,
`CHOICE` and the spatial-only `CONCENTRATION_EVIDENCE` and `REPEAT_SAVE_EVIDENCE` (QUALITY-14.T2c), whose
`damageSource` is `{ executionOrdinal }`. A reaction's
save window, its Legendary Resistance and its reactor windows run in the child action (the action host's own
`ACTION_EVIDENCE` transition and public `FAILED_SAVE_CHOICE` pending stay). QUALITY-18.T6 deleted the
last leftover of the retired path, the `MOVEMENT_REACTION` pending summary kind: the move's offer is the
`REACTION_CHOICE` summary. The `encounterMovementReaction*` modules that remain are discovery, facts, perception
and the child's continuation, all live; no movement window-die field and no `liveMovementReactionPersistence`
module exist any more.

**Higher-level check (current, D127; the child's incoming gate since QUALITY-9.T1b2).**
`reactionTrigger.higherLevelCheck` (`{ ability, baseDc }`) makes a reaction cast below the triggering cast's
level owe an ability check at DC `baseDc` + the cast's level (`castReactionCheckRequirement`). The parent's offer
uses it only to decide whether the reactor can be offered the reaction (`castReactionCheckAbility`); the check
itself is rolled by the reaction's own child action as its `TRIGGER` incoming gate (see "Trigger-check gate" in
[persistence](persistence.md)). The inline check at the parent's pause (the offer's `check`, the pause's roll and
its failed-counter bookkeeping) was deleted by QUALITY-9.T1b3c.

A creature that makes several spell spends in one terminal commit (the cast's caster: the cast, then its counter)
commits them as one mechanics batch: `EncounterMechanicsBatchInput.characterSpellConsumptions` is an ordered list, each
entry fenced by the same `expectedStreamVersion`, its own `beforeUsed` and `afterUsed = beforeUsed + 1`, applied in order
with one stream bump (`planEncounterMechanicsBatch`). Discovery prepares the caster's counter against a target with the
cast's slot already spent (`projectSpellSlotSpend`), on the same Character version, so the offer matches what commits.

#### `DAMAGE_TAKEN` (current, REACTION-4.T2)

Current since QUALITY-8.T1d2b (D219): every reaction to a hit, `ATTACKED_SELF` or `DAMAGE_TAKEN`, held by a
Character or a creature, is chosen from the held `HIT_BY_ATTACK` offer and runs as its holder's own child
action; see "The hit a child answers" in [persistence](persistence.md). The child commits the reaction's
effect as its own (the resistance below; Parry's and Uncanny Dodge's adjustment, which lasts until its holder
is attacked), and the resumed attack is prepared again against the target as the child left it, so that
effect counts as any active effect does and the attack's own `ATTACKED` event ends it, on a hit or on a miss
(`targetEndedEffects`). The child binds a `TRIGGER` resistance to the types the reaction's trigger names
among those the offer keeps (`reactionTriggerDamageTypeIds`, the same rule discovery offers it by). A
reaction paid from a pool or a charge is still not offered.

`reactionTrigger: { kind: 'DAMAGE_TAKEN', damageTypeIds }` (a user-authored Absorb Elements) rides the same
pause as `ATTACKED_SELF`: discovery (a `HIT_BY_ATTACK` event, see "Event hooks") offers it when one of `damageTypeIds`
is a damage type of the hit attack's `ON_HIT`/`ON_CRIT` outcomes (`attackHitDamageTypeIds`). The candidate and
the sealed pin carry their `trigger`, so a changed trigger is a different offer. The reaction's effect carries
a `DAMAGE_RESISTANCE` grant, which `encounterActiveGrants` turns into a defense of the reactor, so the
damage is resisted before it applies. The follow-up benefit is an ordinary grant in the same effect (a melee
`DAMAGE` bonus until the end of the caster's next turn, scaled by the slot level the reaction was cast with).

The resistance names the triggering damage type rather than a fixed one (`damageTypeSource: 'TRIGGER'` on a
`DAMAGE_RESISTANCE` payload). Discovery returns the authored types the hit dealt (`triggerDamageTypeIds`), and
`prepareEncounterActionEffectPlans` binds the resistance to each, so a hit of cold resists cold only, though the
spell names fire and cold. An ON_CRIT type counts only on a critical hit (`attackHitDamageTypeIds`). A grant
amount that scales by slot level (`SPELL_SLOT_LEVEL`: Absorb Elements' bonus per slot level, Aid) is fixed by the cast level when the compiler builds the effect plan (`modifierGrantEntryPlan`, from the entry point's `spellCastLevel`; a plan without a cast level stays manual). The follow-up
bonus is consumed by the first attack roll (`ON_ATTACK_ROLL`). Limits: only the attack-hit path pauses
(save-based and area damage do not offer it), and the follow-up is spent by any attack roll of its holder, not
only a melee hit (see future enhancements).

#### One reaction offer and one pin (current, QUALITY-7.T1)

Every reaction the event table offers is built by one function, `offerNativeReactions`
(`apps/session-worker/src/nativeEncounterReactionCandidate.ts`). A caller names the reactor, the reactions it holds
and the events of the moment. The function asks `discoverEncounterEventHooks` which reactions those events meet,
prepares each as the ordinary action it is, lets the caller's `admit` refuse one or add what the moment needs (a
counter's check, a roll window's die, the roll mode a reaction imposes), holds it to its own invocation range on the
Scene and to the reactor's action economy, and returns the candidates. A reaction that is stale or that its own
target requirements refuse is not offered. The four callers differ only in the moment they raise:

| Moment                   | Caller                             | Pause                           |
| ------------------------ | ---------------------------------- | ------------------------------- |
| `HIT_BY_ATTACK`          | `nativeEncounterAttackReaction.ts` | `CAST_REACTION` (holds the hit) |
| `SPELL_CAST_BY_OTHER`    | `nativeEncounterCastReaction.ts`   | `CAST_REACTION`                 |
| `TARGETED_BY_CAST`       | `nativeEncounterCastReaction.ts`   | `CAST_REACTION`                 |
| `ATTACK_AIMED_AT_OTHER`  | `nativeEncounterAimedReaction.ts`  | `CAST_REACTION`                 |
| `ATTACK_ROLLED_BY_OTHER` | `nativeEncounterRollReaction.ts`   | the attack roll's d20 window    |

Every sealed offer pins its reactions with one schema, `encounterReactionPinDtoSchema`
(`packages/schema/src/shared/ruleExecutionReactionChoice.ts`): the reactor, the action, the preparation checksums and
the `trigger`, which is any `reactionTrigger` kind. The former per-trigger pin schemas (hit, cast and roll window) are
removed. Every chosen cast reaction (a counter, a reaction to being named a target, a reaction to an attack aimed at
another) runs as its holder's own child action (D219), which spends its own slot and reaction there, so a pending
context carries no used reactions. `usedReactionSpend.ts` spends only the reactions to an attack roll's d20 window.

The offer's `kind` names what it holds: `COUNTER` for counters to a cast (`SPELL_CAST` pins), otherwise the trigger of
its pins, `TARGETED_SELF` or `ATTACK_ON_OTHER`. The schema refuses an offer whose pins do not match its kind.

Transitional: a Scene move's reaction keeps its own host and pin until QUALITY-18.T6. Its offer is the shared `REACTION_CHOICE` summary (QUALITY-18.T5): `targetActorId` is the reactor and the optional `reactorTokenId` names the reactor's token, so the tabletop badge and the decision drawer read one shape for movement and action offers.

#### `ATTACK_ON_OTHER` (current, SPELLS-31.T4k1b; D217)

`reactionTrigger: { kind: 'ATTACK_ON_OTHER', requiresSight, targetWithinFeet, holderEquippedCategory }` binds a
reaction to another creature's attack on a third creature (the Protection fighting style). The reaction targets the
attacker, and its `IMPOSE_ROLL_MODE_ON_TRIGGERING_ROLL` outcome authors the roll mode.

After a single-target attack's gates and before its d20, `createNativeCastPause` (`nativeEncounterCastPause.ts`) runs
the aimed stage when the action makes an attack roll at another creature on a Scene. `discoverNativeAimedReactions`
asks each other Character, in actor-id order, except the attacker and the attacked creature. It reads the Scene only
for a Character that holds such a reaction and reads sight only when the rest of the trigger is met. The offer is the
shared `REACTION_CHOICE` in the `CAST_REACTION` pause, so it has no pause kind of its own and the one timed decline
covers it; its offer kind is `ATTACK_ON_OTHER`. A decline asks the next Character. A use runs as a reaction child
(D219): the child's own commit spends the reactor's reaction, and the attack resumes from it with the child's roll mode
imposed (`imposeChildRollModes`) on the attack roll's contributors, keyed `reaction:<reactorActorId>` with the
`reaction` rule source, after the attack's currentness checksum is taken. Undo and void of the child follow the D219
reaction-child rules.

A `SIGHT` invocation range on a single-target action has no distance: the user must see the target
(`refuseUnmetTargetRequirements` adds an actor-sees-target requirement), and the client gets no range preview. Limits:
the stage runs on the single-target attack path only (a Character's or a Creature's attack with a Scene), the
reaction's own graph is not run (its roll mode is read from its authored facts; the child action of QUALITY-8 runs
it), and only armor and shield categories count as equipped. Proof: `nativeRoomProtection.test.ts`.

#### Timed reaction offers (current, SPELLS-31.T4r, D207)

Every reaction offer declines itself when its time runs out: `REACTION_CHOICE` (a hit, `SPELL_CAST`,
`DAMAGE_TAKEN`, `ATTACK_ON_OTHER`, a Scene move's contact); a `ROLL_WINDOW` is the roller's and waits. The Campaign's
`reactionSeconds` (default 5, 3 to 15, set by the GM in the table settings) is frozen into the Run's policy snapshot at
Run start with the other play settings. `readPendingRunDecision` (`encounter-persistence/pendingReads.ts`) is the one
home of the deadline: `answerBy = occurrence.updatedAt + reactionSeconds`, or `updatedAt` itself when the offer's reactor
(the reaction's `targetActorId`, the movement choice's `reactorActorId`, the window's reactor) is controlled by a member in
the Run's `afkUserIds`. The pending summary carries `answerBy`; the timer applies to GM creatures as well.

The Session Durable Object keeps the deadline: after each commit it records the earliest `answerBy` in
`room_reaction_timeout` and schedules its alarm for it. When the alarm runs, `settleRoomReactionTimeouts`
(`apps/session-worker/src/roomReactionTimeout.ts`) issues the decline (`DECLINE`) as the Campaign
owner through the path a member's answer takes (`commitMovementDecision` for a movement reaction, `commitRoomEncounterCommand`
otherwise). Its command ID is a UUIDv5 of the occurrence ID and version, and it carries the offer's
`expectedVersion` and `expectedOccurrenceVersion`. So a member's or the GM's answer that settled the offer first makes the
decline stale. A replayed alarm reuses the same key and so replays the committed result, and a late member answer after the
decline is rejected by the revision fence. The GM can still answer or void an offer at once.

`SET_AFK` (a tool command) marks a member away: a player may mark only themselves, the GM anyone. It is refused while a
decision is pending, so a deadline never moves under an open offer. The GM projection lists `afkUserIds`; the player
projection carries `viewerAfk`. A timed offer shows a countdown and large buttons, and Enter takes its first option only
while the question itself has the focus. Esc sets it aside like any other modal (below); the time keeps running, shown on
the badge. Proofs: `nativeRoomReaction.test.ts` (expiry, GM answer, stale late answer, replayed expiry, AFK and its
authorization), `nativeRoomCounterspell.test.ts`, `nativeRoomCuttingWords.test.ts`, `nativeMovementDecisionReplay.test.ts`,
and the `player-browser` journey's Shield answered with Enter.

**Where a pending decision is asked (RULES-9, user decision 2027-01-01).** One rule picks the surface from the
decision's own data (`decisionNeedsMap`): an answer that names a creature or a place on the map, or a decision that
covers several creatures, is asked in the side panel; anything else in a modal. Both render
`CampaignTabletopDecisionContent`. The modal opens by itself for whoever must answer
(`answersForEncounterActor`: a player for the actors they act for, the GM for those no player acts for); everyone else
the decision is projected to has the header badge. Initiative scoring and order belong to the GM. "Look at the map",
Esc or a click outside sets it aside without answering, until the badge is pressed or another decision comes; what was
typed or picked is kept. `useDecisionModal` keeps it from interrupting: it
waits for a pressed pointer to be released, leaves the focus with someone typing, and never focuses an answer.
Prepared Encounters' decisions follow the same rule on the Session page (`CampaignEncounterDecision`).

### 0 hit points (D63, current)

A Creature or custom Run actor stores `defeated`. `nextEncounterActorDefeated`
(`rules-runtime/encounterActorDefeat`) sets it when a change takes the actor from above 0 hit points to 0
and clears it once the actor has any; an actor at 0 of 0 (a lair or hazard) is never defeated. Every Run
hit-point write uses it: `planEncounterMechanicsBatch` (all damage and healing paths), the GM's
`UPDATE_ACTOR` edit and `REVERT_LAST_ACTION`.

A defeated actor takes no turns (initiative skips it but keeps its place), no reactions or opportunity
attacks (`encounterMovementReactionSources`), no Legendary Actions and is no Legendary target
(`encounterTurnLegendaryDiscovery`). It is never a Cleaving continuation target
(`buildEncounterCleavingCandidate`), has no action choices and cannot act (`ACTOR_DEFEATED`) nor, for a
player, move its token. Naming one as a `RESOLVE_ACTION` target is the overridable `TARGET_DEFEATED`
warning; Disarm refuses it.

A Character at 0 hit points is never defeated; it is dying (D96). Dropping to 0 adds the System's 0 hit
point condition (`creatureConditionCapabilityRegistry`'s `zeroHitPointsConditionDefinitionId`; D&D: Unconscious), and regaining hit points removes
it, in `planEncounterMechanicsBatch` and the Sheet's hit point commands. `REVERT_LAST_ACTION` removes it
with the damage that caused it and refuses to undo a heal that woke the Character.

A Character's play state carries `hitpoints.deathSaves` (`successes`, `failures` and `stable`; every
creator writes zeros). The pure rules live in one module, `schema/shared/characterDeathSaves`, because the
receipt replay in `schema` must apply the same arithmetic as the writers: the Encounter mechanics fold
(`encounterCharacterMechanicsBatch`), the Sheet reducer (`sheetCommandReducer`) and Undo
(`actionRevert`, which restores the previous `deathSaves` exactly).

- Damage that drops a Character to 0 and overflows by at least its maximum is massive damage: dead.
- Damage at 0 adds a failure (two for a critical hit, `DAMAGE.critical`), clears `stable`, and is dead
  when the damage is at least the maximum.
- Three failures is dead; there is no separate flag.
- Regaining hit points from 0 resets the saves. A dead Character ignores healing (`HEAL`).
- A Sheet hit point edit above 0 revives a dead Character; the Sheet applies the damage rules with
  `critical` false.

A dead Character is treated like a defeated Creature wherever the Run reads defeat
(`isEncounterActorDefeated`, `skippedEncounterActorIds`, `defeatedEncounterActorIds`), but the Run
keeps no copy of it (ADR 0034 decision 4): the death fact is read from the live Character play record as a
`DeadCharacterIds` set (`readDeadCharacterIds` in persistence, the `characterDead` flag of the room's
`ACTOR` capture, and `deadCharacterIdsOfTargets` for state staged inside one turn or batch). Everyone
sees a dead Character as "Dead" through the Defeated presentation. A frozen actor (a completed Run, or a
departed Character) no longer reads its Character and reads as not dead. In an ASSISTED Run a dying
Character (0 HP, not stable, not dead) makes a death save as its turn starts (D96, current): a d20 with
no modifiers, rolled by the actor's controller through the roll prompt (`DEATH_SAVE` trigger) or by the
auto-roll preference. 10 or more is a success, 2-9 a failure, a 1 two failures, a 20 regains 1 HP (resets
the saves and removes the 0-HP condition through the heal rules); three successes stabilize, three
failures kill. `deathSavesAfterRoll` (schema) owns the rule. The stage runs after Recharge and before
incoming `START_OF_TURN` effects and is not undoable; a MANUAL Run prompts nothing.

First Aid (D98, D106 slice D, current) is an authored basic action on the reusable `CHECK` action test: the
actor makes one authored check (`invocation.check`: `checks` plus a `FIXED` dc; a `CONTEST` dc is in the schema
and refused by the compiler until ATTACK-7 slice C) and the `ON_CHECK_SUCCESS` path runs only on success. The
dnd5e compiler supports exactly one check and a `STABILIZE` outcome; the planner admits `CHECK` only on the
`BASIC_ACTION` source. The SRD authors First Aid as an Action with Wisdom (Medicine), DC 10, a touch-range single
target. Since RULES-2.T6e3b2 (D173) it runs the generic check action (**Check outcomes** below): its success runs the
`STABILIZE` outcome through `settleTargetOutcome` and commits a `CHECK_ACTION` output, and no First Aid output, settlement or
undo branch remains. The target comes from the command (a custom actor is refused and a MANUAL Run refuses it as `ASSISTED_ONLY`).
`STABILIZE` declares the `DYING` target precondition in the System's outcome registry (`targetPrecondition`, read through the
adapter's `outcomeTargetPreconditions`); a target that fails a declared precondition gives its overridable warning at admission,
before any roll (`TARGET_NOT_DYING` for `DYING`, in place of `TARGET_DEFEATED`), and once overridden the Action is spent with no
roll (`TARGET_PRECONDITION_WARNING_CODES`, D173 Q1). Touch range reuses the Healer's Kit warnings. The helper's one-roll
`ON_ABILITY_CHECK` grants (a Help) are consumed with the Action. The roll card is credited to the helper, never hidden from the
GM, and de-duplicated by the app-roll attempt identity. GM undo, through the generic check receipt, restores the Action, the used
Help and the target's death saves and keeps the roll on the record (`packages/rules-runtime/src/encounterBasicActionCheck.ts`,
`packages/encounter-persistence/src/actionRevert.ts`).
Spare the Dying is authored from the same `STABILIZE` outcome (`packages/source-data/src/srd/spells/spare-the-dying.ts`; room journey `apps/session-worker/test/nativeRoomStabilizeAction.test.ts`). The Sheet tracks death saves (current, D96): the `SET_DEATH_SAVES` Sheet command (`sheetCommandReducer.ts`) and `CharacterSheetDeathSaves.tsx`.

**d20 window (SPELLS-31.T4c1a, current).** A roller holding `AFTER_ROLL` rolled dice on its own active effects pauses a rolled d20
before the check settles. Two commands act on one occurrence: the d20 response pends a second `ENCOUNTER_D20_WINDOW`
`KERNEL_EVIDENCE` snapshot (discriminated `source`: `CHECK_ACTION`, `CONCEALMENT_CHECK`, `ESCAPE_CHECK`; no rule receipt, version +1), then
its `pause` is the `ROLL_WINDOW` member of the one pause union. `ROLL_WINDOW_USE { requestId, optionId, faces? }` or
`ROLL_WINDOW_DECLINE` resumes the System-owned bounded choice (index 0 declines),
appends the die to the d20's `addedDice`, settles the check with the final total and ends the spending effect in the same transaction.
A GM void of a window is refused. Options and their ids derive from the held grants and the roll's evidence checksum, so a homebrew
die or trigger runs the same path. Rolled-die faces stay a d4 (`ROLLED_DIE_FACES`).
(`packages/rules-runtime/src/encounterD20Window.ts`, `packages/encounter-persistence/src/checkActionResponsePersistence.ts`).

**d20 window on the action TEST save (SPELLS-31.T4c1b2, current).** A single-target action's TEST save whose target holds `AFTER_ROLL`
saving-throw dice stops at the roll like the damage-save chain does, but inside the action's own pending: the pause is `ROLL_WINDOW` on the
`ENCOUNTER_ACTION` context (`d20Policy: null`, roller = the target), and it freezes `{continuation, initialFactsChecksum, d20}` of the
rolled save. `advanceNativeActionGraphs` opens it when `saveWindow.heldDice` is non-empty and resumes the TEST with the settled `d20`
(`resume.resolution.kind: 'ROLL_WINDOW'`), so Legendary Resistance, reactions, on-hit riders and the OUTCOME phase follow unchanged. The spent
die is recorded on the rolled die as `spentEffectId`, so the commit ends the effect from the evidence alone. The summary projects the
window without a `trigger`. Saves governed by sight skip the window (deferred edge). The nested OUTCOME save, area, movement-reaction and
spatial saves are T4c1b3/T4c1b4; the failed-save choice stays its own `FAILED_SAVE_CHOICE` pause after the outcome is known (D203, T4c1b5): a creature whose save still fails after a window-spent die is offered it next at the action, area and movement-reaction sites (`nativeRoomWindowLegendaryResistance.test.ts`).

**d20 window on the area save (SPELLS-31.T4c1b4, current).** A caught creature whose `ENCOUNTER_AREA_ACTION` save is sealed with `saveWindow` (per-target `ENCOUNTER_ACTION` snapshot) and who holds `AFTER_ROLL` saving-throw dice keeps its roll as `rolledJson` (ENTER_DICE faces; an auto-roll is stored the same way) instead of settling it. Once every save is rolled, `nextEncounterAreaWindowRequestId` picks the rolled holder acting earliest (`initiativeActionOrder`: turn order, owned actors behind their owner) and `openEncounterAreaSaveWindow` swaps that target's snapshot for its `ROLL_WINDOW` snapshot, one window at a time; the settled `{kind:'ROLL_WINDOW', d20}` answer is stored in `testedJson`, so the commit replays the faces and never re-rolls. `encounterAreaSaveAwaiting` says whether a target waits on a `ROLL` or a `WINDOW`; the `AREA_SAVES` summary projects `windows` beside `saves`. The commit ends spent dice through `windowSpentEffects`. Struck collision saves (D159) are never windowed; zone and forced-movement saves stay system-rolled (D170); the movement-reaction save is T4c1b4b (below).

**d20 window on the movement-reaction save (SPELLS-31.T4c1b4b, historical: the inline movement reaction engine it describes was deleted by QUALITY-18.T2c; the reaction child runs the window as any action does).** The mover rolls the save a reaction makes it take (ADR 0034 decision 3), so when it holds `AFTER_ROLL` saving-throw dice the reaction's TEST save pauses in a `ROLL_WINDOW`. The reaction mechanics are prepared with `saveWindow`, so the save graph allows for the held die, and `movementReactionSaveWindow` hands the mover's dice to `advanceNativeActionGraphs`. The pause is retained on the `ACTION_EVIDENCE` phase (`phase.pause`, valid only with `d20Policy: null` and a TEST `twoPhase`) and projects as the mover's `ROLL_WINDOW` pending; `ROLL_WINDOW_USE`/`ROLL_WINDOW_DECLINE` are movement-reaction evidence commands whose `requestId` is the sealed window request. `executeEncounterMovementReactionAction` settles the answer (`settleEncounterD20Window`) into `{kind:'ROLL_WINDOW', d20}` and resumes the TEST; the replay path reads the retained save d20 off the snapshot's pause (`retainedD20Evidence({pause})`) and re-answers a window from the retained receipt's `addedDice` (`windowAnswerForRetainedEvidence`). The reaction effect plan ends the spent die with the reaction (`windowSpentEffects`). Legendary Resistance after a window-spent save is T4c1b5.

**D168 window on the Sheet roll path (SPELLS-31.T4c1c, current).** `carriedTestDice` returns `afterRollOffers` beside `addedDice` and `spent`; `createRollRecord` stores them on the roll record and `withAfterRollDie` / `withoutAfterRollOffers` amend it. The apps layer (`rollDocuments.ts`) owns authorization and the holder-effect end; no pause object exists, since a Sheet roll is a single mutation. Only the latest retained roll can take a die. **Sheet attack rolls (SPELLS-31.T4c2c, current).** A Sheet attack row carries the held attack-roll dice as `attackAfterRollOffers` (`activeAfterRollAttackRollDice`, projected in `projectCharacterRuleActionMechanic`); `resolveCharacterSheetRoll` hands them to `carriedTestDice`, so the attack offers, spends and declines through the same roll record as a check or save.

**Scaled rolled die (SPELLS-31.T4c2, current).** An `ADD_BONUS_DIE` payload may carry `facesScaling: { classId, levels: [{ level, faces }] }`, a die that grows with the granting creature's level in one class (Bardic Inspiration's d6 to d12). `prepareRecurringActiveEffect` settles it when the grant is applied (`bindFacesScaling`, beside `bindTriggerDamageTypes`): `faces` becomes the row `selectScalingRow` picks for `sourceClassLevels[classId]` (the base `faces` when the granter has no level in that class or none is reached) and the field is dropped, so the stored grant is a plain `{ count, faces, sign, timing }` and a later level-up changes nothing. `activeRolledDieGrants` throws on a stored payload that still carries `facesScaling`. Nothing names a feature: the SRD Bardic Inspiration is a bonus-action `ACTION` effect (`resourceUse` its charge, 60 ft, one creature other than the user, 10 minutes) whose two `AFTER_ROLL` grants (ability check, saving throw) spend through the existing D168 windows; the `CLASS_BARD_BARDIC_INSPIRATION` closed rule is deleted. Attack rolls take the same die through the D168 window: encounter attacks since T4c2b, Sheet attacks since T4c2c.

**Reactor d20 windows on an attack roll (SPELLS-31.T4c3b1 and T4c3b2, D207; historical, deleted by QUALITY-9.T1e3).** A chain of reactor windows after the roller’s own window once let each Character holding an `ATTACK_ROLL_BY_OTHER` reaction roll a die against the attack roll. It is gone: the `ROLL_WINDOW` pause is the roller’s alone, one window on its held dice (`targetSaveWindow` returns the roller’s dice), and a reaction against another creature’s attack roll is a reaction child (next paragraph). Deleted with it: the reaction die option and its pin, `answeredReactorActorIds` on the pause payload, `spentReaction` on a rolled added die, `windowReactions` on the stored `RESOLVE_ACTION` command, `targetReactorSpend` on the application outputs, `attackerActorId` and `answerBy` on the `ROLL_WINDOW` pending summary (the drawer’s reactor wording and the timed decline with them), `planNativeWindowReactions`, `buildEncounterWindowReactionReceipt`, `windowSpentReactions`, `encounterWindowReactionDie` and `usedReactionSpend`. Ability checks and damage rolls stay a GM ruling.

**Reaction die as a child action (current on the action host, QUALITY-9.T1e1 and T1e2; D219 "Roll-window reaction die").** The window reaction die it replaced is deleted (QUALITY-9.T1e3). The reaction runs the reaction as its holder's own action, like every other chosen reaction (see persistence.md, "The die a child rolls against a rolled attack"): the `CAST_REACTION` offer of kind `ATTACK_ROLL_BY_OTHER` keeps the frozen TEST and its rolled d20, the chosen reaction is recorded as a reaction child, the room's resume reads `triggeringRollSubtraction` from the committed child through the System's `executionOutcomeCapabilityRegistry` adapter (D&D reads the `dnd5e.subtract-from-triggering-roll-proposal` operation and the `triggering-roll-die-*` evidence nodes its graph rolled, sized by the `dnd5e.triggering-roll-die-faces` fact), and the die the child rolled is recorded on the parent as `reactionChildren[].rolledDie`. The engine holds the rolled attack d20 for each reactor after the roller's own window (`encounterActionRollReaction.ts`), and the resume applies the recorded dice to the kept d20 as after-roll dice of the attack domain (`withEncounterReactionDice`), so the d20 is never rolled again.

**Damage roll window (SPELLS-31.T5e2a, current; D208).** The pause kind is `ROLL_WINDOW` for both rolls; its payload is `D20WindowPausePayloadDto | DamageRollWindowPayloadDto`, told apart by `isDamageRollWindow` (`packages/schema/src/shared/ruleExecutionDamageRollWindow.ts`). A cast modifier may author `damageRerolls` (a count: `base`, optional ability modifier, `minimum`), so a paid modifier rerolls up to that many of the cast's damage dice after they are rolled; the SRD Empowered Spell is this option, and its closed rule is deleted. The Worker passes `damageRerolls` only for a Character action (`payableCharacterDamageRerolls`), from `payableDamageRerolls` (`character/characterCastModifiers.ts`): no offer when the action spends a capacity use, otherwise one per modifier whose pool is the cast's own spent pool with `afterRemaining >= cost`, or any pool when the cast spends none. After a SINGLE phase, or an OUTCOME phase with no nested d20, that rolled damage dice (`rolledDamageDice`), `holdEncounterDamageRoll` returns PENDING with the frozen phase evidence, roller `SOURCE` and `d20Policy: null` (`encounterDamageRollWindow.ts`). `ROLL_WINDOW_USE` names `dice` (from one to the option's `maxDice` rolled dice, each once, with `faces` for entered rolls); `settleEncounterDamageRollWindow` refuses a die the roll did not roll, a face above its die and an unoffered option, and the replay applies the rerolled values without reopening the window. The summary projects `DAMAGE_ROLL_WINDOW` (`dice`, `options`). The reroll cost joins the cast's same-pool spend in one `resourceConsumption` (`settledCharacterActionSpend`), which refuses an answer whose option is no longer payable. Movement reactions, legendary actions and retained replays open no damage window.

**Area damage roll window (SPELLS-31.T5e2b, current; D208).** A point area rolls its damage once on the shared frozen tape (`createFrozenRollTape`), so the window opens once per area, for the caster, after every caught save (and Legendary Resistance) is settled and before any damage lands or any push pick opens. The Worker's area commit (`nativeEncounterAreaRules.ts`) keeps the tape (`settleEncounterAreaAction`'s `sharedRolls`), and `openEncounterAreaDamageRollWindow` holds the outcome of a creature that rolled every die on it (`encounterDamageRollWindow.ts`). The area snapshot carries `damageRoll: { rolls, window?, reroll? }` (`EncounterAreaActionPendingContextDto`), set by `holdEncounterAreaDamageRoll`. The answer maps each rerolled die back onto the tape by its place in the frozen evidence (`rerolledEncounterAreaRolls`), `decideEncounterAreaDamageRoll` refuses an unoffered option, unoffered dice and more dice than `maxDice`, and the commit replays the area on the rerolled tape, so every creature takes the new total; the cost joins the cast's spend as for one target. Convex verifies the stored transition by recomputing it (`requireAreaActionAnswer` in `actionAreaPending.ts`), admits only the caster's controller or the GM (`actionResumeAdmission.ts`), and projects the open window as the caster's `DAMAGE_ROLL_WINDOW` summary. Rays (`makesAttackRoll`) roll per entry with each ray's answer and open no area window; a GM removal that settles the area skips it.

**Attack reaction triggers and the roll-mode outcome (SPELLS-31.T4k1, authoring current, execution staged; D217).** Protection (Fighter, Paladin and Champion) and Giant Killer (Hunter) are authored from generic options, with no closed rule. `reactionTrigger { kind: 'ATTACK_ON_OTHER', requiresSight?, targetWithinFeet, holderEquippedCategory?, attackerSize? }` binds a reaction to a creature attacking another creature that stands within `targetWithinFeet` of the reactor (predicates: the reactor sees the attacker, the reactor has an item of an equipment category equipped, the attacker's size is in a range). `reactionTrigger { kind: 'ATTACK_RESOLVED_ON_SELF', outcome: 'HIT' | 'MISS' | 'ANY', requiresSight?, attackerWithinFeet?, attackerSize? }` binds it to an attack against the reactor once it has hit or missed. `attackerSize` and the actor relationship module `TARGET_SIZE_RANGE` share one `sizeRange { minimumSizeCode?, maximumSizeCode? }` contract (inclusive, at least one bound, evaluated by `sizeInRange` in `systemSizes.ts`; a missing or unknown size is outside the range). The outcome `IMPOSE_ROLL_MODE_ON_TRIGGERING_ROLL { rollMode }` is plumbed like `SUBTRACT_FROM_TRIGGERING_ROLL`: a path-gated target-only operation (`dnd5e.impose-roll-mode-on-triggering-roll-proposal`) whose action fact carries `imposedRollMode`, and a `REACTION_ONLY_OUTCOMES` entry that refuses it on any trigger but `ATTACK_ON_OTHER`. Giant Killer's reaction attack is an ordinary reaction weapon attack (`weaponAttack: {}`, no paths); the trigger is the offer. **Staged:** both triggers have a row in the trigger registry (`events/reactionTriggers.ts`, QUALITY-6), so the dnd5e compiler accepts them: Protection compiles to the impose-roll-mode proposal (its Sight range bounds no distance), and a reaction attack that carries its own outcomes compiles as a test action. Giant Killer's bare Effect still compiles as refused, as every Feature weapon attack does (`weaponAttack: {}`, no entries until a wielded weapon supplies them). At play time `appendActions` (`characterActionRuleFacts.ts`) pairs a Feature weapon attack with each wielded weapon attack of its trigger and activation; no weapon attack is itself a reaction, so a Feature attack activated by a reaction pairs with the weapon's action attack (D219, QUALITY-8.T1c1), one reaction action per weapon attack. Neither row names a moment yet, so `reactionHookMet` returns null for them and no event offers them: the shared offer (QUALITY-7) and the child action (QUALITY-8) name each moment and evaluate its predicates (distance through `measuredDistance`, the equipped category through the reactor's equipment facts), and the single-target evaluator still refuses a Sight range until then.

Hide and Search (ATTACK-10.T1, current) are authored `SELF` check actions with per-observer outcomes, built from generic
options (ADR 0038); nothing in code names Hide.

- **Authored shape.** Hide checks Dexterity (Stealth) against `dc: { kind: 'PASSIVE', passiveDefinitionId }` (the System passive,
  for example Passive Perception, whose skill is the passive's authored `skillDefinitionId` in the System) and applies `CONCEAL_FROM_OBSERVERS
  { observers: 'NON_ALLIES' }` for an `UNTIL_DISPELLED` duration that is consumed by `ON_ATTACK_ROLL`. Search checks Wisdom
  (Perception) against `dc: { kind: 'CONCEALMENT' }` and applies `DETECT_CONCEALED`. Both compile to the existing check
  pipeline with a `resolution` discriminant on `BASIC_ACTION_CHECK` (`CONCEAL` or `DETECT`); Escape keeps its own command.
- **Per-observer DCs freeze at creation.** The pending check context holds each observer's passive score, or each concealment the
  actor can search, so the settle needs no further loads and the player's pending read keeps `dc: null`.
- **State.** The stored effect is a `schemaVersion 2` active rule effect whose immutable definition carries
  `LOCATION_CONCEALMENT { concealmentTotal }`; the observers it still hides the holder from live in the mutable lifecycle
  (`concealedFromActorIds`, sorted, unique). Search, the GM command and the movement prune change that set through
  `updateLifecycleCas`. A set that would become empty ends the effect in that same write (`deleteCas`), whichever of Search, the
  movement prune or the GM command emptied it, and the receipt (root `consumedGrants`, the prune entry, the observer receipt's
  `endedEffect`) keeps the record so undo re-creates it exactly. A settled Hide replaces the roller's existing concealment the
  same way: the old effect is deleted in the settlement and recorded in the root receipt, so undoing the Hide restores it.
- **Ties go to the observer.** An observer notices when its score (passive, or Search total) is at least the Stealth total; the
  hider is hidden from observers whose score is strictly lower. One rule for both (`encounterConcealment.ts`).
- **Scene gating.** On a Scene an observer that really sees the hider has noticed it, so a Hide never freezes such an observer
  into the set (`resolveEncounterObserversSeeing`, read by the Worker per observer on the action's locked Scene) and the Scene's
  sight decides at attack time. Without a Scene (the neutral environment, where everyone sees everyone, D94) the GM decides the
  circumstances: the persisted observer set is authoritative.
- **Attacks.** Off a Scene, `resolveAttackSight` treats a subject as `UNSEEN` by an observer its concealment still hides it from,
  whatever the observer's Senses (D100); on a Scene the Scene decides. The attack-roll caption and advantage follow the existing
  unseen-attacker path. The believed
  mode must not reveal which observers failed, so it treats the hider as hidden from any non-allied target while a concealment
  exists; the true mode uses the set and may cancel it ("Advantage cancelled: the target can sense you"). The first attack
  roll consumes the concealment for everyone (`discoverEncounterEventHooks`, SPELLS-27: any effect that lists the event as a `LIFECYCLE` trigger of either
  timing in `endTriggers`, so Invisibility ends the same way).
- **Redaction.** The observer ids are GM knowledge. They live only in the stored effect and receipt; no player projection,
  timeline line, pending read or roll card carries them, so the hider's and other players' views never name the observers.
- **Movement prune.** Committing an Encounter-bound token move on a Scene drops from each concealment the observers that now
  see the hider, when the hider's or an observer's token moved (`planConcealmentPrune` plans it from the predicted Scene and the
  movement plan's targets; `applyConcealmentPrune` writes it through `updateLifecycleCas`). The dropped ids are recorded in the
  room's `sceneConcealmentPrunes` evidence row keyed by the move command, and the GM's `UNDO_LAST_SCENE_MOVE` of that move
  gives them back (`restoreConcealmentPrune`) to a concealment that still exists, and re-creates one the prune ended unless the holder has a newer concealment.
  A standalone move (no Encounter version) cannot move a token bound to an active Run, so it has no prune. Automation MANUAL
  plans no movement targets, so it prunes nothing; the GM command is the override there.
- **GM command.** `SET_CONCEALMENT_OBSERVERS` adds or removes observer ids on an existing concealment (GM only, recorded in the
  receipt, undone by `REVERT_LAST_ACTION`). It is the override for lighting and other circumstances the engine does not
  derive.
- **GM projection (D116, AC 10.6).** The GM's actor projection carries `concealment` (`listConcealment` in `encounterConcealment.ts`,
  filled by `withActiveGrants` in `encounter-persistence/nativeProjection.ts`): the effect id the command targets, the frozen
  `concealmentTotal` and `observerActorIds`, or `null` when the actor hides from no one. It is `omit`ted from the stored Run actor
  state (`encounterRunState.ts`) and absent from the player actor contract (`encounterPlayerActorDtoSchema`), whose projector copies
  fields one by one, so no projection read or room frame to a player names an observer or the effect. The turn-order drawer lists every other actor as "Hidden from" (button: Stop hiding) or
  "Noticed by" (button: Hide) and sends the command; the set members are the observers the creature is hidden from. Proofs: the
  per-viewer unit test in `encounterPlayerProjection.test.ts`, the room test in `nativeRoomHideAction.test.ts` (the GM's commit delta
  has it, a player's messages never do) and the live journey `apps/web/tests/live-backend/encounterHide.ts`.

- **Creature attacks on the GM projection (VTT_UI-8, current).** A GM actor Feature carries `attacks`: the to-hit bonus,
  the grip where one is authored and every hit damage part (dice and damage type) of each attack Effect, resolved by
  `creatureFeatureAttacks` (`encounterFeatureActionCapabilityDiscovery.ts`) with the bound weapon's bonuses and the same
  `creatureDamageExpression` that binds an action's facts. Conditional riders of other Features are not part of it, and
  `damage` is empty when the source cannot state the whole hit. It is part of the source facts stored by checksum, so a
  Run projected before the field existed has none until its source facts are rebuilt. The player actor contract has no
  Features.

### Condition mechanics (D94, current)

A System's condition-rule-state definition authors what a condition does as data, in its `mechanics`
list (`packages/schema/src/shared/ruleState.ts`); the SRD seeds them in
`packages/source-data/src/srd/ruleState.ts`, and a homebrew condition authors its own the same way. There
is no condition-specific code. Each mechanic is one of:

- `D20_ROLL_MODE`: advantage or disadvantage on attacks by the holder, attacks against it (any, within or
  beyond a distance), its saving throws (some abilities or all) or its ability checks;
- `SAVE_AUTO_FAIL`: the holder fails saves of the listed abilities;
- `SPEED`: the holder's speed times `numerator / denominator`, rounded down (0 sets it to 0);
- `HITS_AGAINST_CRITICAL`: a hit against the holder within a distance is a critical hit;
- `APPROACH_SOURCE_FORBIDDEN`: a willing move of the holder that ends closer to the condition's source
  is a rule warning (ADR 0034 soft enforcement).

A `D20_ROLL_MODE` on attacks or checks may set `requiresHolderSeesSource`: it then applies only while the
holder sees one of the condition's recorded sources (a save mode cannot, since saves fold in at load).

**Condition sources (SPELLS-29, D134).** A condition outcome authored with `recordsSource`
(the authoring toggle "The Acting Creature Is Its Source", a core option) records the acting creature on
the `CONDITION_OWNERSHIP` contribution of the effect that owns it (`sourceActorId`). The SRD Fear spell and
every SRD Creature action that frightens author it. `encounterConditionSources` reads a held condition's
sources; a condition held before its effect, applied by hand, or owned by any effect without a source is
unsourced, and an unsourced condition's sight-gated modes always apply. Action preparation
(`prepareEncounterActionMechanics`) filters the attacker's and target's mechanics by sight through the
injected `loadSourcesSeen` (the Worker's `readNativeLiveSourcesSeen`, the attack-perception rules). Any
Encounter actor can be a source, not only the action's actor and target; a source no longer in the
Encounter, or with no token beside the holder's on the Scene, is unseen. A flow that injects none keeps
the modes always on. The room's initial voluntary or teleport move (`prepareNativeLiveMovement`; forced
moves never warn) refuses an unacknowledged approach with `RULE_WARNINGS` (`CONDITION_SOURCE_APPROACH`),
which `MOVE_SCENE_TOKEN.acknowledgedWarnings` overrides; the tabletop shows "Do it anyway". The move
receipt records no override yet. Undoing the action that applied the condition removes its effect and so
its source.

**Fleeing a condition's source (SPELLS-29.T2, D134).** A condition outcome authored with `fleesSource`
(the toggle "The Holder Must Dash Away From Its Source", shown only with `recordsSource`) adds `fleesSource`
to the effect's `CONDITION_OWNERSHIP` contribution. `encounterConditionFleeSources` lists the recorded
sources of the held, sourced, fleeing owners. An Action other than Dash taken by such a creature
(`RESOLVE_ACTION` and area actions; `encounterFleeActionWarnings`) raises the overridable
`CONDITION_SOURCE_FLEE` warning, and the turn movement projection (`turnMovement[].fleeSourceActorIds`,
read by `readTurnMovementView`) drives the tabletop's "Dash away from the source" prompt. Shown and
softly enforced, never blocked. SRD Fear authors it.

**Failed-by rows of a direct save (current, RULES-9.5; ADR 0043).** The `ON_SAVE_FAIL` path of a saving throw may select
its result with `FAILED_BY_TIERS` rows `{ failedBy, resultBlocks }`. Exactly one row applies, the highest the save
reached. `resultTiers.ts` is the one place a tiered result is read, for hit-point tiers and failed-by rows alike:
`resultTiersOf` lists an action's tiers, `selectResultTier` picks one from the facts and `selectResultTierPlans` keeps
the active-effect plans it makes. `compileActionPlans` returns the margins as `compilation.failedByTiers`, and each plan
of a row carries `failedByTier`. The TEST total is not in the OUTCOME graph, so the specializer derives `saveFailedBy`
from the TEST outputs (`testOutputs` on `specializeOutcomeTemplate`) and the plan selector from the settled d20, both
through `saveFailureMargin`: DC minus total, at least 1, and exactly 1 for an automatic failure, whose total did not
fall short of anything. A failed save that another rule turned into a success runs the success path, so no row applies.
Refused by name: rows beside hit-point tiers or a roll table on one action, and tiers of either kind on a save a placed
zone makes. A grant that adds half damage on a success (`spellSaveSuccessDamage.ts`) carries only the lowest row's damage.
In a point area every creature reads its own row from the area's one damage roll, so a row may roll
more dice than the one below it but not dice of another size in the same place (the same limit as hit-point tiers).
SRD Mummy and Mummy Lord Dreadful Glare, Ghost Horrifying Visage and Medusa Petrifying Gaze author rows; the gaze is a
passive save, which the Encounter does not start yet. Limitation of the Mummies' `SOURCE_IMMUNITY`: that immunity is per source, so a save against one mummy does not make the target immune to other mummies (SRD text covers all mummies).

**Failed-by rows of a follow-up save (current, RULES-9; ADR 0043).** The `onFailure` of a `FOLLOW_UP_SAVE` may hold the
same rows: `{ kind: 'FAILED_BY_TIERS', results: [{ failedBy, endCurrent, resultKind, gate?, outcomes }] }`, each row
what a plain failure holds. Only an immediate save made once reads its margin, so the schema refuses rows on any other
and the form does not offer them. Rows are replace-only and need one at 1, by the same check as a direct save's.
`resultTiersOf` lists them, `resultTierActions` narrows the action to each row (one lasting-effect plan set per row) and
`encounterActiveEffectPlans` picks the row from the nested d20. The hit's graph is made before that d20 is rolled, so it
holds every row: a `nested-save-row-failed-by-<n>` node (`dnd5e.nested-save-failed-by-row`, PURE) reads the save's path,
total and DC and republishes the path only for the row `selectResultTier` picks. It opens no row for a made save, which
is what a failure turned into a success settles as. A row's gate node reads the row node, and interpretation re-executes
both. Rows share the save's one damage roll and, for a condition they restate, its immunity fact. Forced movement and a
hit point maximum reduction are refused by name in a row, as in a gated band. SRD Drow Hand Crossbow, Pseudodragon
Sting, Sprite Shortbow and Homunculus Bite author rows.

**Timed conditions in a band (current, SPELLS-33.T4i3e, D172; supersedes D149's no-link note for this form).** A
gated or plain failure band of an immediate `FOLLOW_UP_SAVE` may time its `CONDITION` outcomes: each carries
its own `duration`, and one may carry `endsWithOutcomeId` naming a sibling condition of the same band that it
lasts only while; a condition the band leaves untimed applies as always. A timed condition may also carry
`endTriggers` ("End On", RULES-9), events that end it and leave its siblings, such as waking (`DAMAGE_TAKEN`,
`ACTION_USED_ON_HOLDER`) a creature that stays poisoned. `checkConditionEndTriggers` refuses them on any condition
outside the failure of an immediate one-time save, and the form hides the field there. `timedBandConditions` (`systems/dnd5e/effectActionBandConditions.ts`) validates the band and
the compiler plans the first timed condition that ends with no other as the recurring effect and every other
timed condition as an entry of `marginRiders` (at most `MAX_ACTION_RIDERS` = 3) with its own `initialRemaining`,
end triggers and `rider-condition-duration` node (later ones `-2`, `-3`), ordered so each follows the one
it ends with (SPELLS-33.T4i3g: any number up to the `MAX_CONDITIONS_PER_PATH` bound, as a chain, a fan-out or
both). A rider's `endsWith` is `'PRIMARY'` or the index of an earlier rider. Compile refuses by name a timing
outside the failure band, a link without a duration, a self-link, a link to anything but a timed sibling
condition of the band, and conditions that end with each other (a cycle). Roots create the riders through one
function, `createLinkedRiders` (`encounterActionEffectPlans.ts`), which sets the required-nullable
`linkedEffectId` of each stored definition to the effect it ends with: the recurring effect created beside
it, or an earlier rider (`riderEffects` stays index-aligned with the plan, a rider not applied is null) (the worker settlement,
area, legendary and movement-reaction roots; a test reads each root to prove it). Ending an effect ends the
effects linked to it, transitively, in the same transaction and receipt: `discoverEncounterEventHooks` adds
them to `ended` (`withLinkedDependents`, `activeEffectLinks.ts`), so every event-hook end seam (damage taken,
action used on the holder, attack hit, the end of a hold, a spent saving throw, regained hit points) releases
both conditions, and undo restores the ended records as it does any ended effect. The turn kernel expires a
linked effect at its own boundary once the effect it links to expired or was ended by damage; effects run in
`createdOrdinal` order, so the primary runs first. Sheet ends (holder or GM ends of a grant) never link, so they
need no cascade. Out of scope (future-enhancements): a cure or a GM condition edit that removes the primary
condition does not end the rider. The SRD Giant Centipede authors poisoned for 1 hour and paralyzed while
poisoned this way.

**Turn-end roll gate (current, SPELLS-4.T2h2, D178).** A result block's `lifecycle.turnEndGate { minimumRoll }`
compiles to a recurring effect whose end-of-turn step is the repeat-save pipeline with a bare d20 (no ability,
modifier 0, DC `minimumRoll`, outcome rule `NONE`); the plan stores `recurrence.turnEndGate` with the child's own
frozen `condition-duration` graph and its `PLAY_ABSENCE` contribution. `persistEncounterTurnEffects` mints the
child when the turn result's d20 path is `ON_SAVE_SUCCESS`: `turnEndGateChildEffect`
(`encounterEffectTurnEndGate.ts`) returns a one-tick `START_OF_TURN` effect whose `linkedEffectId` is the rolling
effect (so it ends with it) and whose id derives from the parent's. A failed roll mints nothing. Turn advances
are not revertable, so the minted child needs no Undo handling. Blink is the SRD user; nothing in the runtime
names a spell.

**Damage-triggered repeat save on a timed condition (current, QUALITY-15.T3k).** A timed save condition ends early
when its result block is a `SEQUENTIAL` `SEQUENCE` (UUID `resultBlockId`) holding the condition outcomes and a
`FOLLOW_UP_SAVE` with `timing ON_TRIGGERS_ONLY`, `repeatTriggers [DAMAGE_TAKEN]`, `onSuccess END` and
`onFailure CONTINUE`; `repeatingDirectFollowUpSavePlan` compiles it and the held effect owes a repeat save on each
damage (`planDamageSaveChain`). Dominate Beast, Dominate Monster, Dominate Person, the dryad Fey Charm and the
succubus Charm author it; the vampire Charm already did. The compiler names none of them. The effect-compile golden lists the five rows that moved from refused.

**Timed save condition with no authored early end (current, RULES-3.T2).** A timed condition on a failed save
that authors no early end compiles and runs to its duration (ownsTimedTestCondition): Blinded for 1 minute, or
Blinded and Deafened together, ends with the last round of the minute, outlasts its source's defeat and ends
with the Concentration that maintains it. The compiler no longer refuses the shape, so the record answers for a
printed end it leaves out; `printedAccuracy.test.ts` in `packages/source-data` checks the SRD records against
the printed text.

**Lasting results of a hit (current, RULES-5.T1).** The same plan owns an attack: `timedConditionPlan` holds the
lasting results of a rolled test, a save or an attack, and `ownsTimedTestCondition` is its one lifetime carrier.
A hit path may hold several result blocks, an instant one (its damage) and one lasting block whose duration and
lifecycle end everything in it together: one or more conditions, and any number of grants, which
`blockGrantEntry` merges into the plan's one grant. The block compiles to one plan. A plan that
holds a grant on a rolled test carries `resultGate` (the test's hold paths), so a miss or a successful save
leaves no effect behind; the condition itself was already a test outcome of its path. Other blocks of the test
may deal damage or apply a condition that stays, on any result. Lasting results in more than one result block
are a plan each (RULES-6.T1c, above). A grant authored alike on a hit and a miss still compiles as before. `hitLastingResults.test.ts` and the
room's `nativeRoomHitLastingResults.test.ts` prove it for a Character's and a Creature's homebrew attack.

**Several results with no attack or save (current, RULES-5.T2).** An activated action that rolls no test applies
every `ON_USE` result it states, whether its blocks are `SINGLE` or `SEQUENCE`: `directResultSequence`
(`effectActionResultSequences`) splits the action into the cast of each result, and their graphs run side by
side in authored order in one commit. The conditions and grants of one result block are one result
(`holdsOneResultBlock`): each condition is a proposal on the `ON_USE` path with its own immunity fact, as a
failed save's or a hit's conditions are (`conditionBlockGraphDefinition`), and the same `timedConditionPlan`
holds them with the block's grants and ends them together. Grants alone in a block are one grant
(`blockGrantEntry`). Result blocks with different durations are separate lasting effects, each ending on its own
(RULES-6.T1b): `mergeDirectResultGraphs` runs the conditions of every block as one set of `ON_USE` proposals, so
each keeps its own immunity fact, and keeps one grant marker node however many blocks grant. A block the plan
cannot hold (a turn-anchored block with no duration to count) is still refused with
"D&D conditions and grants of one result block need one effect that holds them all until they end." Barbarian
Reckless Attack and the Berserker's and Minotaur's Reckless are authored this way (`recklessAttackEffect`, one `ON_USE` path per grant): a
free use on the holder's own turn whose attack advantage ends with that turn and whose advantage for attackers
ends at the start of its next. The
sequential composition (D156) stays its own route: it is one active effect that holds a recurring heal, a grant
and the temporary hit points it owns, and it takes a heal and a grant before the general split does. It claims
only parts that share one end (RULES-6.T1c): the same duration with its scaling, turn anchor and end triggers.
A heal and a grant that end on different terms are separate plans.
`noTestResults.test.ts` and the room's `nativeRoomNoTestResults.test.ts` prove it for a Character's and a
Creature's homebrew ability, on its user and on another creature.

**Ruling longer than the turn bound (current, QUALITY-15.T3i and T3i2, D222).** The 14,400-turn bound (D188
amendment) stays. A timed GM ruling whose authored duration exceeds it (Geas, 30 days) compiles with `campaignMinutes`
on its plan (minute, hour, day and week durations only; a month or year is still refused) and
`recurrence.expiration { kind: 'CAMPAIGN_MINUTES', minutes }` on its definition, with no recurrence stage and no tick
count. The lifecycle must carry `expiresAtCampaignMinute`: the cast's absolute Campaign minute plus `minutes`, or an
explicit `null` for a Campaign with no clock, which lasts until the GM ends it. The stamp is made at the cast:
`prepareEncounterActionEffectPlans` takes `campaignClockMinute` and refuses a Campaign-minute plan planned without it;
the room reads the clock fresh through `LiveCaptureReads.readCampaignClockMinute` (the `CAMPAIGN_CLOCK` room-inputs
read, memoized per command in `roomLiveCaptureReads`). Every funnel that plans effects (single action, area and
chosen-creature casts, contest holds and Legendary Actions; QUALITY-15.T3i3) reads it through the one helper
`readCampaignClockForEffects` in `encounterActionEffects.ts`, which reads only when the plans count Campaign minutes;
every input that carries the reader requires it, so a missing reader is a type error, not a runtime branch. The effect survives Run completion unchanged
(`planCarriedOverEffects` plans nothing for it: it holds no rounds, so its stamp is already the Campaign expiry), and
a later Run's START (`planResumedCarriedEffects`) only expires it once the clock has reached the stamp. The Campaign
clock advance ends it, for every effect kind, through `expiredCampaignClockEffects` and the GM-only `END_ACTIVE_EFFECT`
Sheet command in `campaigns/clockGrantExpiry.ts`.

**Initiative restores (current, SPELLS-31.T5o).** A PASSIVE effect with `triggerCode: ROLL_INITIATIVE` (path code
`PASSIVE`) and a `RESTORE_RESOURCE { chargeId, floor, whenAtOrBelow }` outcome raises a feature charge when its
holder's initiative settles: Perfect Self (`kiCharge`, floor 4) and Superior Inspiration (`bardicInspirationCharge`,
floor 1), both at `whenAtOrBelow: 0`. It is a Character-only fact. `appendActions` (`characterActionRuleFacts.ts`)
lists the restores of a feature, option or feat effect (`character/characterInitiativeRestores.ts`, kept out of the
`encounter*` modules the web boundary test forbids) in `initiativeRestores` instead of the action sinks, and the
rule evaluation carries them as `initiativeRestoreSources`. `planCharacterInitiativeRestores`
(`encounterInitiativeRestores.ts`) reads the Character's resolved pools: a charge with no resolved pool restores
nothing and one that names two pools throws. A pool with at most `whenAtOrBelow` uses remaining is raised to
`floor`, never past its maximum; every source reads the pool as the roll found it, so two sources on one pool
take the higher floor in any order. The plan is applied as the `characterResourceRestores` of a Character
mechanics batch (the pool's `resourceUsage` row drops to the new `used`, refused as stale when the row is not what
the plan read). Persistence runs it at settlement, see [persistence](persistence.md). Equipment, Creature features
and a Reinforcement's own initiative roll are not discovered (known gaps from SPELLS-31.T5o).

**Source immunity (SPELLS-31.T5l, D156).** A creature can be immune to one source's use of one action.
Two authored forms compile to the plan's `sourceImmunity` (`sourceImmunityPlan`). A `SOURCE_IMMUNITY` outcome
on `ON_SAVE_SUCCESS` gives `appliesTo: SAVE_SUCCESS`, keyed by the action's effect id, lasting its result
block's `conditionDurationTurns`. `perTargetLockout` on an at-will `SPELL_GRANT` gives `appliesTo: EVERY_TARGET`,
keyed by the grant id, and is `INDEFINITE` (the source's long rest; a Run holds no rest, so it lasts the Run).
The encounter planner creates the immunity as a second effect on the holder in the plan's `riderEffect` slot
(`riderMaintained: false`, so it outlives the source's Concentration). It holds one `SOURCE_IMMUNITY` state
contribution `{ immuneToId, sourceCharacterId, sourceLabel }`. The compiler refuses a save immunity under
Concentration and a lockout beside a second timed condition. Admission (`encounterSourceImmunityLabel`) refuses a
single-target use against an immune holder ("Immune to <label>"), and an area leaves that holder out: the pending
area seals it as `unaffectedActorIds`, caught but not tested, so the persisted Scene check still matches. It matches
by source actor, or for a Character by source Character, since a carried effect outlives the Encounter actor.
A spell grant's `allowedCreatureTypeIds` narrows the targets of its casts (`targetingExcludesCreatureType`).
An area save that allows or excludes creature types catches every actor in it, and the same filter seals the
ones it rules out in `unaffectedActorIds` (D156, SPELLS-33.T3a3). The receipt's GM lines read "<label> was
unaffected". A zone refuses the restriction, since its entry saves do not filter by type. SRD Cloaker Moan
(excluding aberrations) authors it.
A save condition with no authored end compiles when it lasts at most one round, since no repeat save or end
event can fall inside that round. SRD Intimidating Presence (save immunity) and Chains of Carceri (lockout
and creature types) author it, as do the SRD Cloaker's Moan, the Nalfeshnee's Horror Nimbus, and the Frightful
Presence of the Tarrasque and the 20 adult and ancient dragons (SPELLS-33.T7a). The creature fears share
`minuteFearSaveEffect` in the source data: Frightened for a minute with a repeat save at the end of each of the
target's turns. A chosen option's spell grant reaches spell access through `snapshot.features` (SPELLS-31.T5t),
so Chains of Carceri is automated in play.

**Chosen-feature spell access (SPELLS-31.T5t).** `buildCharacterSpellRuleFacts` reads class, subclass and heritage
features from their compiled definitions, and Feats, Background features and selected options from
`snapshot.features` by provenance. Candidates and `spellAccess` carry source kind CLASS, SUBCLASS, RACE, SUBRACE,
FEAT, BACKGROUND or OPTION, plus `acquiredParentId` for OPTION. `findCompiledSpellGrant` is the one lookup from an
access to its authored grant, used by charge resolution and the Sheet projection.

**Spell access candidates are bounded by selections (RELIABILITY-21.T35).** A CHOSEN spell grant contributes one
candidate per spell the Character picked (`getChosenGrantTargetIds`); its authored list does not become
candidates, so the contract carries no selected flag. A GRANTED grant contributes its listed spells as before. The Builder's picker
offers and validates a chosen grant's list through `resolveCharacterChosenGrantChoices`, so an off-list pick is
refused there (`CHOSEN_GRANT_SELECTION_INVALID`), and a recorded pick for an unreached source still reaches the
policy and is excluded with its level reason (`SOURCE_LEVEL_LOCKED`, `PROGRESSION_LEVEL_LOCKED`). Candidate count
therefore scales with a Character's picks, not the catalogue: Magical Secrets lists most SRD spells, and the
candidate and decision caps (999 sequence) hold for a level 20 Bard.

**Repeat attempt gate (SPELLS-29.T1a, D134).** A `FOLLOW_UP_SAVE` repeated at the end of the
target's turn may author `repeatAttemptGate` (`allow: WHEN_MET | WHEN_UNMET` over the same target→source
`PERCEPTION` as `repeatRollInfluence`; the schema refuses the two together). The compiler pins it as adapter
facts and makes the frozen graph's `repeat-save-d20` an `evidence.optional-integer-range` enabled by the
bound fact `dnd5e.repeat-save-attempt-allowed`. When the gate refuses the attempt, the binding requests no
roll and the effect continues unchanged, or expires on its last tick; the save-test node still runs on
the settled minimum, so a refused attempt's graph outputs are not a save result and only the interpreted
`ATTEMPT_REFUSED` counts. Perception the room cannot resolve (no Scene, or a source with no token) is
unmet, as for `repeatRollInfluence`. SRD Fear authors `WHEN_UNMET` `SEE` (the save is made only out of the
caster's sight). The schema accepts a gate only on a save first made at the end of the target's turn, since
the plan for a save made at once on application carries none.

**Repeat-save thresholds (SPELLS-4.T2m1c).** A repeated `FOLLOW_UP_SAVE` authored `attempts: THRESHOLDS`
(`successesToEnd`, `failuresToResolve`, `consecutive`; `onSuccess` END, `onFailure` CONTINUE, no escalation) freezes
the three counts into the definition's neutral `recurrence.saveThresholds` and carries the running count on the
active effect as `lifecycle.saveTally`. Each end-of-turn save advances the tally in the same CAS as
`remainingTicks` (the turn plan's UPDATE `afterSaveTally`, covered by `afterLifecycleChecksum`; persistence
accepts only a one-save step, `isSaveTallyStep`, reading the mode from `recurrence.saveThresholds`: only a
`consecutive` tally may zero the opposite count). Reaching `successesToEnd` ends the effect. Reaching
`failuresToResolve` settles it: the attempt gate refuses further rolls, the effect stops saving and its
duration keeps counting down. `consecutive` zeroes the opposite count on each result. The tally is
system-neutral state and the thresholds are neutral definition data; only the adapter decides what reaching them means.

**Held escalation and duration completion (QUALITY-15.T3ad).** A thresholds repeat on one timed held condition may
author `onFailure` OUTCOMES with `endCurrent: false` and one condition: the effect owns that condition from the cast (a
`CONDITION_OWNERSHIP` contribution beside the held one, so ending the effect early, such as its Concentration,
releases it), and the failure that settles the tally applies it without ending the effect. Its `onDurationComplete`
OUTCOMES with `endCurrent: true` and one condition is the condition left when the duration runs out without a save
ending it: the last tick removes the held conditions and applies that one, which no effect then owns. The adapter
carries both as facts (`dnd5e.active-effect-repeat-save-escalation-held`,
`dnd5e.active-effect-duration-complete-condition-id`); `repeatSaveEscalations` (`effectActionNestedSave.ts`) decides
which shape a repeat has, and `settleRepeatedSave` applies it. A condition the target is immune to is not left.

A mechanic with `minimumLevel` applies from that level of a leveled condition: a Character's exhaustion
level is a level of the System's Exhaustion condition, a Creature's condition row may record a level, and
any other held condition is at level 1.

A `DEATH` mechanic is written once, when an edit raises a condition onto it, not evaluated while held.
`rules-runtime/conditionLevelDeath` answers that for the two kinds of writer: the Sheet's `SET_EXHAUSTION`,
whose Convex and room hosts pass the answer to the pure reducer, and a GM's `UPDATE_ACTOR` condition edit
on a Creature. A Character goes to 0 hit points with three death save failures (D96), a Creature to 0 and
defeated (D63), and the existing Concentration ends follow. Only the crossing kills, so a Character revived
at the level stays alive; a mistaken death is corrected by lowering the level and then editing hit points
above 0. The schema refuses `DEATH` below level 2: conditions applied by an action or added on the Sheet
sit at level 1 and pass through neither writer, so a death there would not fire.

A `HIT_POINT_MAXIMUM` mechanic (`numerator`/`denominator`, never raising the maximum; SPELLS-10.T1b, the
SRD seeds Exhaustion 4 as one half) is resolved on write, not read live. `rules-runtime/conditionHitPointMaximum`
multiplies the fractions of every held condition at its level, and each writer of a condition level stores the
result in `hitpoints.maximumFraction` on a Character's play state or the Creature actor, and holds current hit
points within the new maximum: the Sheet's `SET_EXHAUSTION`, `ADD_CONDITION` and `REMOVE_CONDITION` (hosts pass
`conditionMaximum` to the pure reducer), a long rest that lowers Exhaustion, and a GM's Creature `UPDATE_ACTOR`
condition edit. Every reader of a maximum then goes through `effectiveHitPointMaximum(max, effects, fraction)`
(grants, then the fraction rounded down, then reductions), so no second calculation exists. Lowering the level
restores the maximum, not the lost hit points.

`rules-runtime/encounterConditionMechanics` evaluates them. `withEncounterConditionMechanics` pins the
held conditions' current definitions on a movement target (`conditionDefinitions`) when the Worker loads
it (`nativeEncounterTargets`), and `applyEncounterConditionMechanics` derives `conditionMechanics` and
folds save contributors into the save rows; a flow that rebuilds a target re-applies it from the pins, so a
removed condition stops applying at once and a condition gained after the load applies from the next load.
Action preparation adds the attack contributors (attacker and target, measured on the Scene, or melee
within and ranged beyond without one) and the `conditionOutcomeRules` binding: the D&D compiler binds
`dnd5e.test-outcome-rule` (`NONE`, `SAVE_AUTO_FAIL`, `HIT_IS_CRITICAL`) into the v2 attack and save test
operations. Single-graph verification recomputes the result path from it, and a two-phase save seals it
in its TEST-phase bound-facts checksum (`requireNativeTestBoundary`). The d20 is still rolled on an
automatic failure. Contests (Grapple, Shove escape) and Disarm add the ability-check contributors, Dodge is
suspended at condition speed 0 (the `SPEED_ABOVE_ZERO` predicate), and the tabletop movement allowances (`readTurnMovementView`, one per speed type) apply the
speed mechanics before Dash. A condition contributor's derived-mode reason names the condition, and is
generic for players when the holder is hidden.

Not modeled (registered in the phase ledger): Unconscious falling Prone, Petrified damage
resistance, Exhaustion 4 and 6, concentration saves under conditions, and conditions on Convex-side
action preparation reads (the room owns resolution).

### Authored basic actions (ATTACK-18 slices A to E, current; D106)

A `BASIC_ACTION` System definition carries `rulesText`, `restrictions` (a nullable Facet, evaluated live: see Restrictions below), `actionCost` and `effects` (the same authored effect list a
Feature carries). Every entry is authored: Dash, Disengage, Dodge, First Aid, Help, Hide, Ready, Search and Use an Object. They are compiled by
the dnd5e effect compiler and run through `RESOLVE_ACTION` as the third action source, `BASIC_ACTION`
(`encounterBasicActionCapabilityDiscovery.ts`, `encounterActionSources.ts`), for Characters and Creatures. Their action id is
`${actor.id}:BASIC_ACTION:${definitionId}:EFFECT:${effectId}`, and the action choices read lists them in the separate
`basicActionChoices` group as ordinary `encounterActionChoiceDtoSchema` entries.

- **Manual adjudication.** The `MANUAL_ADJUDICATION` outcome compiles to the stored-state-free proposal
  `dnd5e.manual-adjudication-proposal`: the Action is spent and nothing is applied, so the GM rules the result. Every stored `RESOLVE_ACTION`
  command carries the resolved action's display label (`encounterActionSourceLabel` of the prepared source, for Character, Creature
  feature and `BASIC_ACTION` sources), and the timeline entry returns it. **Beside one executable outcome (SPELLS-4.T2a3, D156):**
  an `ON_USE` fixed `SEQUENCE` whose other outcomes are all `MANUAL_ADJUDICATION` compiles its one executable outcome as if
  it stood alone (`rulingSequence` in `effectActionCompiler.ts`), and each ruling becomes a further
  `dnd5e.manual-adjudication-proposal` node bound to its source entry, so the GM notes travel on the same commit. A sequence
  with two executable outcomes stays refused.
- **Dodge** is an `APPLY_GRANT` until the start of the holder's next turn with an `ATTACKS_AGAINST` disadvantage modifier
  (`requiresHolderSeesAttacker`) and a Dexterity `SAVING_THROW_MODIFIER` advantage, both under the facet predicates `CAN_ACT` and
  `SPEED_ABOVE_ZERO`, authored as one CHARACTER group and one CREATURE group (unknown contexts fail closed). `withEncounterHolderDefense` (`encounterHolderDefense.ts`) applies the grants
  to the target facts for attack and save resolution, and the target keeps the holder state it found (`holderState`), so
  `rebuildEncounterTurnTarget` re-applies the grants as they stand at each turn stage (SPELLS-20 T5d); the D100 sight rule drops the attack contributor only when the holder
  definitively can't see the attacker (`UNSEEN`). GM undo removes the grant and refunds the Action like any authored action.
- **Exempt senses and save-failure grants (SPELLS-4.T2k1, D156).** An `ATTACKS_AGAINST` modifier's
  `exemptAttackerSenseDefinitionIds` names the System Senses through which an attacker that sees the holder is unaffected
  (Blur: Blindsight, Truesight). A `TEST` whose only outcome is an `APPLY_GRANT` on its failed-save path compiles a
  result-gated grant plan (`saveFailureGrantPlan`, adapter fact `dnd5e.grant-authored-path`) and no OUTCOME graph, like
  `creatureFormPlan`: each creature that fails holds the grant (Enthrall).
- **Suppressed roll influence and attack occasions (SPELLS-31.T4k2a, D156; RULES-2.T9b).** An `ATTACKS_AGAINST`
  `SUPPRESS_ROLL_INFLUENCE` modifier (Elusive suppresses `ADVANTAGE`) carries no contributor: while it holds, the sight
  contributors drop that influence and preparation publishes it in `attackSuppressedInfluences`, so the compiler drops
  every contributor of it from the final attack roll, the attacker's own grants and flanking included. An optional `attackOccasion` (`OPPORTUNITY`, Escape the Horde) limits a modifier to
  attacks made on that occasion; `prepareEncounterActionMechanics` takes the occasion as input, and a movement reaction
  attack is prepared as `OPPORTUNITY`. A Character holder's feature grants come from its grant fold (holder-state
  restrictions such as `CAN_ACT` apply), beside its active effects.
- **Attack decoys (SPELLS-4.T2k2, D156).** An `ATTACK_DECOYS` `ENABLE` modifier (`{armorClass: {amount, abilities}, thresholds: [{id, remaining, minimumRoll}]}`)
  with a path lifecycle `uses` counts the holder's decoys in `lifecycle.remainingUses`. `attackDecoyFor` derives the
  decoy d20 from the minted occurrence id; at or above the minimum for the decoys left the attack is prepared again against
  the decoy's armor class and the binding carries `absorbedByDecoy`, which makes the TEST `TEST_ONLY` and skips reactions and on-hit holds. A hit
  or critical spends a use (`spentUseGrants`, a lifecycle CAS at commit) or, on the last, ends the effect (`consumedGrants`); the root
  receipt keeps both so an undo restores them. Every attack path goes through `prepareAttackBehindDecoys` (SPELLS-4.T2k2b): the action,
  an opportunity attack (salted `${occurrenceId}:${reactorActorId}`, settled through `spentUseGrants` on the REACTION arm) and a Legendary
  attack (salted `${occurrenceId}:legendary:${ordinal}`, `decoyEffectId` in its evidence). An attacker that cannot see the target or has a
  sense in the payload's `exemptAttackerSenseDefinitionIds` (blindsight, truesight) never meets a decoy.
- **Healing received (SPELLS-4.T2n1, D156/D181).** A `HEALING_RECEIVED` `ENABLE` modifier makes every die of hit point healing the holder
  receives take its maximum (Beacon of Hope). `encounterGrantsEnabledDomain` folds it into the target fact `healingMaximized`
  (`encounterMovementTargets.ts`); the dice heal graph's `dnd5e.heal-total` node takes it as the `dnd5e.heal-max` fact beside the
  literal maximum subtotal, so the shared roll is kept and only the total differs per target. Temporary hit points and fixed healing are
  not maximized. Known limit: Beacon of Hope's death-save advantage is description-only until a death-save target exists on the
  `SAVING_THROW_MODIFIER` filter (the encounter death save is a separate single-d20 graph).

- **Healing dealt (SPELLS-31.T4n).** A `HEALING_DEALT` `BONUS` modifier adds hit points to every spell the holder casts that restores hit points
  (Disciple of Life: 2 + the spell's level). `healingDealtBonus` in `characterActionMechanics.ts` folds the applied contributions into the
  heal outcome's expression and into each per-level scaling entry at that entry's level; the `addsSpellLevel` domain param (part of the
  `domainKey`) adds the cast level. A cantrip, a non-spell action and temporary hit points get nothing. The bonus is the caster's, so it is
  resolved with the cast and not per target.

- **Defeat temporary hit points (SPELLS-31.T4i2, D156/D203).** A `DEFEAT_TEMPORARY_HIT_POINTS` `BONUS` modifier gives its holder temporary hit
  points when the holder's own action reduces a hostile creature to 0 hit points (Dark One's Blessing: Charisma modifier + warlock level, at
  least 1). `encounterDefeatReward.ts` holds the pure pieces: `reducedToZeroHitPoints` reads a receipt (never mirrored damage),
  `defeatTemporaryHitPoints` folds the holder's `modifierGroups` and `defeatRewardMechanicsBatch` builds one `TEMPORARY_HIT_POINTS`
  application that keeps the higher pool (phase `DEFEAT_REWARD`). No Convex function executes Encounter commands, so the room is the single
  settlement path and covers spell and weapon damage alike: `applyRoomEncounterMechanicsBatch` takes the root action's `damagerActorId` (the
  action's actor, or a Cleaving response's source), `collectDefeatReward` records a hostile defeat, and `settleDefeatRewards` gives the killer
  its reward fresh, as a post-settlement step beside `settleDamageMirrors` (the ledger stage of `settleRoomEncounterAfterCommit` in `roomEncounterAfterCommit.ts`);
  `RoomEncounterStore.transact` fails a command that collected a reward it never settled. A reward that landed marks the root `damageMirrored`,
  so undo of it is a typed refusal. Turn and zone damage have no damager and reward nothing.

- **Incoming attack gate (SPELLS-4.T2k3, D156).** An `INCOMING_ATTACK_GATE` `ENABLE` modifier (`{savingThrow}`) makes any creature that
  targets the holder with an attack or a harmful spell first pass a save against the effect source's spell save DC.
  `advanceNativeIncomingGate` (session worker) runs before the cast-reaction pause: a prompted player rolls the save at a
  d20 pause (an `INCOMING_GATE` pause on the `ENCOUNTER_ACTION` context), anyone else is rolled server-side. A pass is remembered as
  `passedIncomingGate` (the settled gate), carried by every later pause so a replay skips the gate; a fail commits `ENCOUNTER_GATED_ACTION`, the
  source's spend with nothing of the action. Area effects are not gated. See the T2k3 handoff for the gaps.
  The gate is general (QUALITY-9.T1b2, D219): "a roll the action's source must pass before its action runs", with an
  `origin` of `WARD` (this modifier) or `TRIGGER` (the check a reaction child's authored trigger asks against the cast it
  answers, `owedNativeTriggerCheck`). Both use the same pause, fences, pass memory and gated commit; only a failed ward
  offers a retarget, and only a passed trigger check is written to the receipt (`passedGate`). A child that owes its
  trigger's check is asked that check alone, not also a ward of the creature it targets (deferred edge).
  Before a failed save loses the action (SPELLS-4.T2k3b) the attacker is offered another creature: an `ATTACK_RETARGET`
  pause (`{gate, options}`) on the `ENCOUNTER_ACTION` context (`ATTACK_RETARGET_CHOICE` summary). `DECLINE` commits the same gated action;
  `OPTION` replays the command retargeted to the chosen creature (`retargetEncounterAction`; the admission and the worker derive
  the same command and fingerprint), so range, sight, visibility and any ward of the new target are evaluated afresh. The
  currentness checksum is exempt for that one transition.
  Holder-owned wards (SPELLS-31.T4k2b, D156): the gate also reads the holder's own feature grants from its grant fold
  (`heldIncomingGate`; Active Effect wards first, lowest id, then fold grants), where the ward id is the grant id and the
  holder owns the DC. `savingThrow` may be `DERIVED_DC` (`incomingGateSaveDc`: `baseDc` + the owner's ability modifier,
  proficiency bonus and static bonuses, as they stand now). An optional `attackerCreatureTypeIds` limits the ward to attackers
  of those Creature types (a Character has none, so it is never covered). Nature's Sanctuary is authored this way. The
  payload's `successImmunity {duration}` is enforced: an attacker that passes the ward leaves a source immunity on the
  holder (`passedWardImmunityPlan` in `encounterWardImmunity.ts`, committed by `apps/session-worker/src/nativeGateImmunity.ts`),
  so it is not asked for the save again; a System that cannot count the duration fails closed.
- **Dash** carries the `MOVEMENT_RULE` kind `ADD_SPEED_TO_MOVEMENT`, compiled to `dnd5e.add-speed-to-movement-proposal`. The
  `RESOLVE_ACTION` commit reads it from the execution trace (`executionAddsSpeedToMovement`), calls `recordTurnSpeedBonus` and stores
  `speedBonusTurn` on the command; GM undo calls `removeTurnSpeedBonus`. The movement budget stays condition-adjusted speed × (1 + bonuses).
- **In-Scene teleport (SPELLS-28.2, Misty Step, Dimension Door).** A SELF `TELEPORT` outcome with a `VISIBLE` or `SPECIFIED_POINT`
  destination and a positive DISTANCE invocation range compiles to `dnd5e.teleport-allowance-proposal` (Dash pattern: no applications,
  the commit reads the stored trace via `executionTeleportAllowance`). The commit records a one-shot allowance (`castCommandId`, `maxFeet`,
  `destinationKind`, `consumedByCommandId`) in `encounterTurnMovements.teleportAllowances` and stores `teleportAllowanceTurn` on the command.
  It expires with the caster's turn row. A `MOVE_SCENE_TOKEN` `TELEPORT` spends it: the room selects the allowance
  (`selectTeleportAllowance`: smallest range that covers the distance, free footprint, `VISIBLE` needs an explored destination) and
  refuses a player's teleport that none admits (`TELEPORT_UNAVAILABLE`, or `MOVEMENT_BLOCKED` for range, occupancy or sight), while the GM's
  stays ungated and spends any unspent allowance. Publication marks it spent (`finish.teleportCastCommandId`). Undo order is the move first
  (`UNDO_LAST_SCENE_MOVE` restores the allowance in the same transaction), then the cast (`REVERT_LAST_ACTION` removes an unspent allowance
  and is refused once a move spent it). This is the one enforced movement exception in ADR 0034: the spell grants the move.
- **Cover tiers (SPELLS-14.T1).** `resolveSquareGridCover` (`packages/shared/src/domains/vtt/optionalCombatGeometry.ts`) works out
  a target's cover on a square grid by the corner method: from the origin corner (an attacker's space, or an area's point of origin)
  that leaves the least cover, one line to each corner of the target's least-covered square, with corners inset a hair so a wall on
  a space's own edge still counts. A barrier that stops movement along a line blocks it (closed doors do, open ones do not), and so
  does another creature's space. The tiers are System data: the System document's optional `cover` (`systemAuthoredDtoSchema`)
  lists ascending tiers with their blocked-line threshold, bonus and whether they block targeting, plus the highest tier creatures
  give on their own. Walls give the tier their lines reach; creatures add lines only up to that cap. The SRD authors half (1 line,
  +2), three-quarters (3 lines, +5) and total (4 lines, blocks targeting), creatures capped at half. The result names the blocking
  creatures for Hitting Cover (ATTACK-14). It returns null off a square grid or for an unaligned space.
- **Cover applied (SPELLS-14.T2).** The Campaign setting `automaticCover` (default on, an automation setting beside
  `trackAmmunition`) is frozen into the Run with the policy snapshot; off means no automatic cover. `prepareEncounterActionMechanics`
  always asks its `loadCover` port for `EncounterCoverFacts` (`encounterCover.ts`, wrapping
  `resolveSquareGridCover`). The Worker reads the live Scene for it (`nativeLiveCover.ts`: attack and cast preparation, the area
  action's per-target preparation, an opportunity attack's reactor→mover lines); the encounter-persistence preview host has no
  barrier reader, so it computes no cover and its previews show the uncovered d20. A tier that blocks targeting is a hard
  `EncounterValidationError` in prepare for a single target, and an area leaves that creature out of the caught set
  (`nativeEncounterAreaRules.ts`, lines from the area's origin point). Any other tier folds into the d20 as generic, labelled
  `foldedBonuses` (`packages/schema/src/shared/d20FoldedBonuses.ts`): an attack's `defenseOrDc` operand, or the saver's `modifier`
  for the abilities the System's `cover.saveAbilityDefinitionIds` names (the SRD names Dexterity). The compiler adds the folded
  amounts to the attack/save facts and the `d20Audit`, so the evidence's `modifier` and `defenseOrDc` hold what the roll used and
  `foldedBonuses` names where the difference came from; the roll record carries the list and the card shows "Half cover +2" (a save)
  or "Half cover: target's defense +2" (an attack). Nothing in code names a cover tier or number. Paths whose host has no Scene
  context (the counterspell cast pause, area collision revalidation) apply no cover.
- **Cover override (SPELLS-14.T3).** The GM sets a target's tier on its Scene token, `coverTierOverride: { tierCode }` (absent =
  automatic, `null` = no cover, otherwise a System tier `code`), through the GM-only `UPSERT_SCENE_TOKEN`. `resolveEncounterCover`
  takes the override first and computes a tier only when `automatic` is set; an unknown code gives no cover. The override is
  direction-agnostic, so it applies to every attacker and area origin. `applySceneGeometryDelta` drops it on `TOKEN_MOVED` and
  `TOKEN_MOVE_UNDONE` (cover is positional), and an opportunity attack ignores the mover's override. The tabletop shows it to
  everyone as a COVER token status.
- **Forced movement (ATTACK-7.T5a/T5b/T5d, D139, D157).** A `FORCED_MOVEMENT` outcome in any direction (`AWAY_FROM_SOURCE`,
  `TOWARD_SOURCE`, `ASIDE` within the action's reach, `ANY`) with an `EXACT` or `UP_TO` distance compiles to `dnd5e.forced-movement-proposal` on its result path (no applications; the Balor's Whip and the Bronze
  Repulsion Breath use it, nothing creature-specific). `interpretSpatial` turns an authorized proposal into a `FORCED_MOVEMENT` directive,
  which the single-target and area room planners pass to the commit as `forcedMovements`. In the action's transaction the room's
  `applyRoomForcedMovements` moves each target, farthest first (ties by actor ID), to a square
  `deriveSquareGridForcedMovementDestinations` (`packages/shared/src/domains/vtt/optionalCombatGeometry.ts`) calls legal: along the
  straight square-grid ray from the source's token for away and toward, stopping before the first barrier or occupied square, or any
  free square within the distance for `ANY` (and within the source's reach for `ASIDE`), as a `FORCED` Scene move: no opportunity
  attack, no movement spent. When a single-target action's movement has two or more legal squares, the planner holds the settled
  outcome (`planForcedMovementDestination` in `nativeForcedMovementDestination.ts`, shared with a won contest, over
  `holdForForcedMovementDestination`, a bounded-choice continuation over the squares with the sealed completion and its
  OUTCOME phase) on a `FORCED_MOVEMENT_DESTINATION` pending; the source's controller or the GM answers `FORCED_MOVEMENT`
  `{requestId, position}`, the planner restores the completion without running a graph again
  (`restoreHeldNativeActionCompletion`, its retained OUTCOME replaying resistance, reaction and on-hit audits) and the commit
  re-checks that the square is still legal. An area action whose settled pushes owe picks holds them on its own
  aggregate snapshot (`forcedMovement {landed, pick}`, `holdEncounterAreaForcedMovement`), one creature at a time,
  farthest first: the room's `readRoomForcedMovementPick` lands the creatures already picked on a copy of the Scene
  (the same `landForcedMovements` simulation `applyRoomForcedMovements` commits with) and offers the next one's legal
  squares; each answer lands it (`landEncounterAreaForcedMovement`) and the planner re-plans the commit, which runs after
  the last answer. Exact away/toward and a movement with one legal square never pause.
  `RANDOM` (SPELLS-33.T6k2a, D159; the Air Elemental's Whirlwind) is rolled once per plan: `interpretForcedMovements` draws
  one of the eight `SQUARE_GRID_COMPASS_RAYS` and the room walks it with `traceSquareGridForcedMovementRay`, the same trace
  away/toward use. It never owes a pick (`upTo` is forced off), so no held area outlives its roll, and it stops short only
  when blocked. The trace returns what ended each walk (`DISTANCE`, `OBJECT`, or the creature in the way), from which
  `landForcedMovements` builds the per-mover landing report: feet travelled, `stoppedBy` (`NONE`, `OBJECT` or the struck
  creature's actor ID) and the rolled ray. A mover stops in the last free square before a creature; movers land farthest
  first, each against the Scene after the earlier landings. The report rides the commit (`forcedMovementLandings`) and
  is recorded on the `RESOLVE_ACTION` command beside the Scene moves undo reverts. A landing path that touches a Scene effect is settled one mover at a time through `persistMovementContacts` (the voluntary movement seam: `prepareRoomForcedMovementContacts` plans it with `collectSpatialMovementCandidates` for `FORCED`, with the room's seeded dice for every creature, D170): entry and per-step zone damage, Concentration checks and a 0 Hit Point stop that ends the path where the creature drops and becomes its landing. The landing records the zones' hit-point changes in `zoneDamage` (and `zoneUndoRefused` when they did more) so a GM undo restores their damage with the Scene move; the undo is refused ("the zones a forced movement set off") for a spent one-shot zone, a Concentration break or a non-damage application, and for a Character target's zone damage. The walk is unrelated to the T6k1
  passage walker, which validates a mover's own path through hostile footprints rather than a forced line. The
  collision's mover damage (T6k2b3, D159) settles in the area commit: each mover that travelled 10 ft or more takes
  `floor(feet/10)` times the authored dice as an unsaved damage action of the pusher (`collisionDamageCapability`), one
  more ordinal entry after the caught creatures' (`kept`), skipped while a pick is still owed. A RANDOM ray is rolled
  once and sealed in `context.forcedMovement.rays` when a pick is first held; a replan reuses it. The Air Elemental's
  Whirlwind authors this block (the closed `CREATURE_AIR_ELEMENTAL_WHIRLWIND_COLLISION` kind is gone).
  The struck creature's save (T6k2b4b, D159) is a second AREA_PENDING hold opened after the movers land
  (`holdEncounterAreaCollisionSaves`): one entry per strike, appended to `context.targets` with a `collision` marker
  (mover, dice, damage type, ability, DC, condition) and its own occurrence id (`encounterCollisionSaveOccurrenceId`).
  Struck entries are not caught: they stay out of the caught checksum, GM removal and the root `sealed` list, and the
  struck creature rolls its own save (a creature's is server-rolled). A failed save takes the mover's dice times
  `floor(feet/10)` plus the authored condition; kept order is caught, movers, struck. Legendary Resistance is the
  generic offer, matched to a creature's first undecided entry.
  The authored `collision` block on `FORCED_MOVEMENT` (dice per 10 ft, a fixed-DC struck
  creature save, a condition) rides the proposal as canonical JSON in a `collision` TEXT port (empty for none), is
  echoed by `interpretSpatial` and reaches `LiveSessionForcedMovement.collision`; a
  collision the System cannot settle (non-fixed-DC save, bonuses, non-UUID id, bad dice) fails closed.
  It fails closed on a non-square grid and on a path through a spatial effect (`collectSpatialMovementCandidates` non-empty). Undo is the
  action's (see persistence, Scene command evidence). Not yet: fog derivation, concealment pruning and grapple breaking on a forced move;
  legendary and reaction actions still refuse spatial directives; an area pick after a GM removal, on an area with no
  aggregate snapshot, or for a creature moved twice fails closed (future-enhancements, Deferred edge cases).
- **Disengage** is an `APPLY_GRANT` on SELF for one `TURN` with an `OPPORTUNITY_ATTACK_IMMUNITY` modifier of the flag kind `ENABLE`
  (empty domain, no payload), anchored to the holder's `END_OF_TURN`. The room reads it with `encounterGrantsEnabledDomain(effects, 'OPPORTUNITY_ATTACK_IMMUNITY')`.
  A `TURN` duration counts the turn in progress (the plan's `includesCurrentTurn`, no own-turn +1); `ROUND` and longer keep the +1. Like every
  grant it ends only at a real turn end (START or ADVANCE_TURN); GM cursor corrections do not tick grants (product-owner ruling, ATTACK-18.2).
- **Free opportunity reaction (ATTACK-13.T2)** is a `FREE_OPPORTUNITY_REACTION` `ENABLE` modifier (empty domain) on the creature a
  reactor may attack without its reaction. `encounterGrantsFreeOpportunityReaction` reads it within each effect's event scope, so a
  `fromSourceOnly` grant (a Mark) frees only its source. The System policy then spends the free allowance capability instead of the
  reaction while that allowance is left; a reactor that cannot act or take reactions gets nothing. The free allowance refreshes
  `EACH_TURN`: its usage lives in `resources.turnUsage[definitionId] = { turnSequence, used }`, and an entry from any other
  `turnSequence` (every turn start and GM turn move bumps it) reads as unspent, so no refresh ever writes it
  (`encounterAllowanceUsed`, `withEncounterAllowanceUsed`). `START_OF_TURN` allowances stay in `ruleUsage`. A movement reaction's
  move settles mechanics, so neither the Scene undo nor the action undo reverts it and the spent record stays.
- **Weapon ability defaults** give a Character's weapon attack its ability when the item authors none. The `equipment-modifier` System
  capability (`withDefaultModifiers`, dnd5e `weaponAbilityDefaults.ts`) runs once in `compileCharacterGrantFoldRuleFacts`, before the grant
  fold, so the Sheet, the live table, the off-hand rule, attack-ability predicates and damage all read ordinary SOURCE-scoped
  contributions. It covers `WEAPON` items (a resolved variant has its parent's category and grants) and only weapon attack triggers; the
  attack's trigger, not the MELEE or RANGED property, decides the domain. The ability rule and its grants are the shared
  `weaponAbilityModifiers` builder, which imports also author from; a Light weapon's melee damage gets the off-hand clamp below. An ability
  grant the item authors for an attack domain and roll (attack or damage) replaces the default for that pair. Proficiency still comes only
  from the item's properties. Creature attacks, spell attacks and unarmed strikes get no default. A System without the capability adds none.
- **Two-weapon fighting damage (ATTACK-9.T5b, D-pending-attack-9-t5)** adds no feature-specific kind. The damage ability modifier of an
  off-hand bonus attack is the existing `min`/`max` clamp on `resolveAbilityModifierBonus` (`max: 0` keeps a modifier only while negative,
  `min: 0` only while positive; the optional finesse kind accepts the same fields), and the `ATTACK_ACTIVATION` facet predicate (folded to
  `ITEM_ACTIVATION`, read from `Dnd5eModifierTarget.activation`) lets one weapon's damage grant differ between its Action and bonus-action
  attacks. The Two-Weapon Fighting style (Fighter, Ranger, Champion) is a pair of GLOBAL melee-damage `min: 0` grants, one per ability,
  gated on a Light weapon, the bonus action and that attack ability (`twoWeaponFightingGrants`); there is no closed rule.
  ATTACK-9.T5c authors the weapons: `withOffHandAttack` and `withOffHandDamage` (shared equipment builders) give each SRD Light melee
  weapon a `BONUS_ACTION` melee attack gated by the `ATTACK_ACTION_OTHER_WEAPON` requirement and split its melee damage ability
  modifier into an Action grant (`ATTACK_ACTIVATION` EXCLUDE) and a `max: 0` bonus-action grant (INCLUDE). Item attack choices carry
  `actionCost`, so the offer names which activation each attack uses.
- **Spell-scoped modifiers (SPELLS-31.T5i1)**: a grant's `SPELL` facet context folds into deferred conditions read against the
  cast spell, like an `EQUIPMENT` context against the attacking item: `SPELL_IDENTITY` (`SELECTED` spell ids), `SPELL_SCHOOL`
  (`MAGIC_SCHOOL`), `SPELL_LEVEL` and `SPELL_DAMAGE_TYPE` (`DAMAGE_TYPE`); any other predicate is `UNSUPPORTED` and fails closed.
  `dnd5eActionRequirementsMet` decides them from `Dnd5eModifierTarget.spell` (id, level, school and the damage type being modified),
  which is null Character-wide, so a spell-scoped modifier never applies there. Spell action facts carry the spell's level and
  school; a spell's own action (no cast) reads them from those facts. A spell's `DAMAGE` modifiers (attack domain `SPELL`) apply to
  attack and save spells alike: each adds once per path, to that path's first damage roll of a type it applies to, so a save
  success's half damage halves it too (Empowered Evocation, Elemental Affinity). Weapon attacks keep the first-damage-roll rule.
- **Rage (ATTACK-9.T1, D113)** is authored data on the compiled path, with no Barbarian executor: a bonus action that spends the
  `rageCharge` binding and applies a 1-minute SELF grant. Four generic shapes carry it. (1) An attack records the ability it used
  (`usedAttackAbility`: the highest ability modifier of the attacking item's own `SOURCE`-scoped modifiers, so a finesse weapon records
  the chosen one and a Character-wide ability bonus from another source adds to the roll without changing the ability) and the `ATTACK_ABILITY` facet predicate gates a modifier on it, so
  Rage's damage bonus applies to Strength weapon attacks only; level steps are three `CLASS_LEVEL`-gated fixed bonuses. (2) A grant is
  state-bound by two lifecycle fields: the end event `ON_INCAPACITATED` as a `LIFECYCLE` `END` trigger in `recurrence.endTriggers` (grants only; the turn-effect
  kernel still rejects it) and `recurrence.endOnConditionIds`, the Conditions that end it (Rage names Unconscious, the SRD's "knocked
  unconscious", so Stunned or Paralyzed keep it). A grant that ends on `ON_INCAPACITATED` also ends when its holder is defeated. The holder-end option
  `recurrence.holderEnd` `{ activation }` lets the holder end the grant at that activation cost. These are found by the D95 detection
  point (`encounterConcentrationEndReason` via `planNativeLiveConcentration`; `grantsEndedByHolderState` picks the grants),
  which returns `endedGrants` beside `concentrationEnds`; the commit validates and deletes them, and a `RESOLVE_ACTION` root keeps
  them in `consumedGrants` so GM undo restores them. `holderEnd` lets the Character's own player end that grant (in an Encounter through the end-grant command, which spends its
  activation; outside one through `END_ACTIVE_EFFECT`/`endCharacterActiveEffect` for a FREE end; every other effect stays Campaign-owner-only, D99). (3) The `SPELLCASTING_LOCK`
  `ENABLE` domain bars every spell cast (`spellcastingLocked` on the action model, reason `SPELLCASTING_LOCKED`), ends the holder's
  Concentration when the grant arrives (end reason `SPELLCASTING_LOCKED`), and `prepareEncounterActionMaintenance` refuses a new
  Concentration with an `EncounterValidationError`. An actor or Sheet edit ends the grant through `endConcentrationAfterEdit`, and damage taken during a
  movement pass (opportunity attack, hazard) through `endHolderStateGrants`, which `persistMovementSettlements` calls for each Run
  actor after its settlement steps have committed (the movement planner does not plan the end, so it lands after the pass, not between
  contacts). Both read the committed holder state (`readHolderEndState`), delete the grants and post a chat notice per grant
  (`postGrantEndMessages`), as the action and turn commits do. A commit that omits a grant its damaged holder's state ends is refused
  ("grant end is missing"); the planner and persistence share one end rule (`grantsEndedByHolderState`). Rage's heavy-armor restriction is an `EXCLUDE`
  `EQUIPMENT_EQUIPPED` condition (category `ARMOR`, property `HEAVY`) on each Rage benefit's facets, the same predicate Monk's Unarmored
  Movement uses. A Rage that ends Concentration (`SPELLCASTING_LOCKED`) adds a Concentration-end child that undo cannot restore, so GM
  undo of that action is refused with that reason (a full restore is a proposed follow-up).
  **Idle turns (ATTACK-9.T6b, SRD Rage "ends early").** The end event `ON_IDLE_TURN` ends a grant at the end of its holder's turn
  unless the holder was engaged since their previous turn. The mark is `idleTurnMark` in the actor's free-form `resources`
  (`encounterActorIdleTurnMark` / `withEncounterActorIdleTurnMark`), hashed in the actor state checksum so it replays with the Run.
  It is tri-state: absent for an actor that holds no idle-bound grant, `ARMED` while it holds one and has not engaged, `ENGAGED` once
  it has. The armed marker is what keeps the damage path free of reads: only a marked actor ever has its effects listed. A grant
  created by an action effect (`persistEncounterActionEffects` through `armIdleTurnActor`) arms its holder, or marks it `ENGAGED` when
  the holder is the current turn actor, so the first check is the end of its next turn (a lenient, recorded deviation from SRD 5.1 on
  every activation path). Engaged means an attack roll (d20 result `ON_HIT`/`ON_MISS`/`ON_CRIT`) against a hostile creature
  (`attackedHostileCreature`) or damage after reductions, and every such site marks through the one `engageIdleTurnActor`:
  action commits, opportunity attacks, Disarm, Grapple and Shove, spell and area attack rolls, reaction attacks, the damage choke
  point, Sheet HP decreases and GM HP edits. `planIdleTurnCheck`, run by `persistEncounterIdleTurnCheck` at the end of the turn commit,
  after the outgoing turn's Legendary Action damage so that damage counts, ends the idle-bound grants of an `ARMED` holder and clears
  its mark, and arms an `ENGAGED` one again. An `END_EVENT_EXEMPTION` feature grant (`ENABLE`, payload `{ events, effectIds }`;
  SPELLS-31.T5f2, Persistent Rage) keeps the holder's own effects with those authored ids from ending on those events: the check reads
  an `ARMED` holder's feature grants (a Character's rules, or a Creature's or creature form's folded grants through
  `encounterActorGrantModifiers`), keeps the exempt grants (`endEventExemptAuthoredEffectIds`, which honors HOLDER_ACTIVE_EFFECT
  restrictions) and leaves the holder armed. Only `ON_IDLE_TURN` reads the exemption today; other end conditions still apply. Skipped-turn ticks run no check for an actor that had no turn. GM undo restores the marks
  an action changed (`idleTurnMarkChanges` on the `RESOLVE_ACTION` root, diffed before and after the commit); Disarm, GM HP edits,
  Sheet HP changes and movement reactions are not undoable. A mark left by a grant that ended another way is reconciled at the next
  END_OF_TURN.
- **Gone with slice B:** the mechanic codes `SPEED_MOVEMENT_BONUS` and `NO_OPPORTUNITY_ATTACKS`, `suppressesEncounterOpportunityAttacks`,
  the `speedMovementBonus` DTO field and `speedBonusTurn` on `USE_BASIC_ACTION`.
- **Gone with slice D:** `USE_BASIC_ACTION`, `UseEncounterBasicActionInputDto`, the catalogue `check` and `mechanics`
  fields, `STABILIZE_TARGET` and `BASIC_ACTION_MECHANIC_CODE`, and `nativeBasicAction.ts` (slice E's deletions, pulled forward).
  Undo restores the actor row exactly: a returned allowance of zero removes its `ruleUsage` entry rather than writing `0`.
- **Restrictions (slice E).** An actor is offered a basic action, and may take it, only when its facet `restrictions` hold; no
  restriction means every actor, Characters and Creatures alike. The check is `encounterBasicActionRestrictionsHold`
  (`encounterBasicActionRestrictions.ts`): it normalizes the facet with the grant-fold restriction normalizer and decides the holder-state
  predicates (`CAN_ACT`, `SPEED_ABOVE_ZERO`, `FREE_HAND`, `TURN_MOVEMENT`, `HOLDER_ACTIVE_EFFECT`) against `EncounterHolderState` (`encounterHolderDefense.ts`), the same live
  decision grant restrictions use; any other predicate fails closed. `HOLDER_ACTIVE_EFFECT { effectIds }` (SPELLS-31.T5f1)
  holds while the holder carries an active effect whose `authoredEffectId` is one of `effectIds`
  (`EncounterHolderState.activeAuthoredEffectIds`): a feature that works "while raging" names Rage's authored effect id, never
  the reverse. A Character feature's `CONDITION_IMMUNITY` grant restricted by a holder-state predicate is deferred by the fold
  and joins `sourceConditionImmunities` only while its restriction holds (Mindless Rage). A damage `RESISTANCE`, `IMMUNITY` or
  `VULNERABILITY` grant restricted by a holder-state predicate is deferred the same way and joins `defenses` through
  `withHolderStateDefenses` (SPELLS-12.T4). `HOLDER_CONCENTRATION_COUNT { min, max? }` holds while the holder keeps that many
  Concentrations (`EncounterHolderState.heldConcentrationCount`, read from the maintained states by `readHeldConcentrationCount`,
  and in the session worker from a `MAINTENANCE_STATES` capture): the double-Concentration ring's psychic vulnerability is an
  ordinary modifier read where modifiers are read, so it ends with whichever Concentration ends and needs no timed grant.
  Each CHARACTER or CREATURE context also normalizes to a
  `HOLDER_KIND` condition on its subject, and a CREATURE context's `CREATURE_TYPE` to a `CREATURE_TYPE` condition (D152): the
  Encounter decides both from the holder's `kind` and `creatureTypeIds`, the Character fold decides them as constants (a Character
  holder, no creature type), so its outputs are unchanged, and item-action requirements always see a Character. `FREE_HAND` is true
  while more hands are empty than creatures the holder holds with a `SOURCE_OCCUPIES_HAND` relationship (`encounterSourceHandHolds`,
  read from every Run actor's active effects) and reads `resolveHandOccupancy` (D107): a Creature's hands come from its equipment
  loadout snapshot, a Character's from the `handFacts` rule input (`characterHandRuleFacts.ts`, built from the equipped slots and the
  TWO_HANDED property). The capability descriptor carries the
  document's `restrictions`. The choices read (`actionChoiceReads.ts`) drops actions whose restrictions do not hold, and the Session Worker
  (`refuseUnmetActionRestrictions`, after `prepareEncounterActionMechanics`) refuses an unmet one as `SOURCE_REQUIREMENTS_NOT_MET`
  before anything is planned. A homebrew copy of the catalogue keeps its `restrictions`, since they are part of the document.
  A Character's activated action is gated the same way by its `ON_USE` path's `restrictions` (SPELLS-31.T5f4,
  `activatedActionHolderRestrictions`): the choices read drops it and the Session Worker refuses it while any one does not hold
  (Frenzy is offered only while Rage is held and Frenzy is not).
- **Gone with slice E:** nothing further; the closed basic-action codes were all deleted by slices A to D (verified by search).
- **Gone with slice A:** `withEncounterBasicActionDefense`, the `dodgeContributors` plumbing, the Dodge Run-resource effect kinds,
  the mechanic codes `DISADVANTAGE_ON_ATTACKS_AGAINST` and `SAVE_ADVANTAGE`, `saveAbilityIds` and
  `suspendedWhileUnableToActOrMove`.
- **Storage.** A reusable definition's document is stored as canonical JSON text (`documentJson`, `definitionDocumentJson.ts`): an
  authored action's effects nest deeper than Convex's 16-level value limit (Dodge is 19 deep), as ADR 0029 already does for authored
  versions. Readers and checksums still see the typed document.

### Spell casting in an Encounter (current, SPELLS-8.T1)

A Character casts a spell through `RESOLVE_ACTION` like a Feature action. The choice is built from the same
`spellCastCandidates` entry the Sheet and the initiative declarations read (`characterSpellCastActions.ts`):
one action choice per offered candidate, so upcasting is choosing the higher-level candidate and the command
has no cast-level field. The action id is `spell-cast:<uuid v5 of the candidate id>`, a fixed length however
long the candidate id grows. The choices travel beside the Character's other actions as
`characterSpellCast` on the Encounter source facts (`encounterMovementTargets.ts`), so the Sheet's own
actions and the movement reactions never see spells. Attack reactions do read them (a spell with a REACTION
activation and an attack or damage trigger is offered like a Feature reaction).

A candidate is offered through the Sheet's own logic, not a copy of it: the spell must come from an active
source (`isActiveSpellSource`: prepared per preparing class, learned for the others, always prepared and
granted spells included) and the candidate must be one of the cast levels the Sheet lists
(`getSpellCastLevels`): the spell's own level, plus every higher level for which the Character owns a slot
(standard or Pact Magic) when the spell reads its cast level. A spell reads it when its authored effects scale by
it (damage or healing `SPELL_CAST_LEVEL` scaling, a `SPELL_CAST_LEVEL` target count, a granted amount of
`SPELL_SLOT_LEVEL`) anywhere in the Effect, including follow-up save/check branches and manifest behaviors, components and proximity rules or compare with it (`CANCEL_TRIGGERING_EVENT`, Counterspell's slot-versus-spell check).
`effectReadsSpellCastLevel` derives that flag from the compiled Effects into `readsCastLevel` on the spell's
action facts and reference mechanics; nothing names a spell. Any other spell is cast at its own level only.
A Warlock's pact slot also pays a cast at the spell's own level and is spent whatever its level. A candidate is
dropped when its decision is not `AVAILABLE` or it is a ritual. A leveled cast paid from a spell-source pool (`LIMITED_USE`, or a `FIXED_LEVEL` grant with `charges`,
SPELLS-8.T8) carries a `resourceUse` of one use of that pool and spends no slot, as on the Sheet
(`sheetResourceUsage.ts`); a cantrip is free, and so is a `FIXED_LEVEL` grant without charges. The pool spend
is the ordinary `resourceBinding` of the compiled entry and GM undo restores it by the pool's owner key. A
`CAST_AT_LEVEL` grant casts at its `castAtLevel` even when it is also `LIMITED_USE`. The Worker does not offer
an attack reaction whose prepared state spends a pool, because the reaction receipt carries no pool spend. A spell is offered only with exactly one active
Effect (a PASSIVE Effect is ignored): one cast is one action and the compiler executes one Effect group per
action. A cast is offered only when the System adapter compiles its entry (`COMPILED`), since choosing one that
stays `MANUAL` could only be refused as stale. The dnd5e Effect-action compiler does not yet execute a group that
needs several entries, so those are not offered. A heal that scales per cast level selects its dice row at compile
time: `healDiceConfiguration` reads the entry point's `spellCastLevel` and picks the row with `selectScalingRow`
(`scalingRowSelection.ts`), the one selector the compiler and the Sheet's `selectValue` share, so the published
graph rolls that many dice (a heal's dice count is structural, unlike a damage upcast, which specializes an
outcome graph from the bound `dnd5e.spell-cast-level` fact). The selector takes rows keyed by a minimum value of
a bound level fact, so a class-level key reuses it. A heal that targets several chosen creatures (Mass Cure
Wounds, Mass Healing Word, Prayer of Healing) is offered with the list target above. Labels read "Cure Wounds (2nd level)"; a cantrip reads its name.

A spell grant may also name the slot pool that pays its cast (`slotCost.poolCode`, a System-supplied code such as
`PACT`, listed by the dnd5e vocabulary as `spellSlotPool` and checked against it by `characterSpellRuleFacts`; SPELLS-31.T5p, D175). The candidate then carries `slotPoolCode`, the decision ladder
requires a slot of that pool (`SPELL_SLOT_REMAINING`, `SPELL_SLOT_EXHAUSTED`, `NO_ELIGIBLE_SPELL_SLOT`) in addition
to the grant's own pool (`RESOURCE_EXHAUSTED`), and the cast spends both: the slot through the ordinary
`spellConsumption.slotKey`, the pool through `resourceBinding`. The rule output lists each slot pool the
Character casts from in `spellSlots.slotPools` (pool code, source class, level, slots, uses; RULES-2.T9g, D193):
dnd5e yields zero or one `PACT` entry, and the neutral readers (Sheet projection, cast slot lookup, on-hit slot
choices, policy adapter) work per pool, with no pool code of their own. A grant with `access: CLASS_LIST_ONLY` and
`classListIds` gives no access; `spellClassListAdditions.ts` is the one merge that adds its spells to those class
lists for the Sheet's preparation catalog and the Builder's merged catalog (the Builder owns the merged list for
prepare and known choices; the Sheet only reads it). The compiler refuses `CLASS_LIST_ONLY` without `classListIds`.
Primeval Awareness has no runtime: the generic `USE_SPELL_SLOT` Sheet command spends the slot and the sensing is description.

The cast level is a fact of the action. `prepareNativeCharacterActionState` copies the policy's `castLevel`
onto the action mechanic as `spellCastLevel`, the dnd5e adapter binds it as the declared fact
`dnd5e.spell-cast-level` (a Game System `factContracts` entry), and the
authored scaling reads it (`dndScalingFactsFromRuleValues`), for damage and non-damage spells alike. Each
spell compiles once per document (`activeSpellEffects`).

The slot is spent in the same Character version as the outcome. `prepareNativeCharacterActionState` returns
`spellConsumption` (`characterId`, `spellId`, `candidateId`, `slotKey`, `beforeUsed`, `afterUsed`) for the slot
the decision names (`readSpellCastSlot`), and none in Manual automation. The batch plan writes
`state.spellSlots` through the Sheet's `updateSpellSlotUsage` and refuses a stale spend (`Encounter Character
spell slot consumption is stale.`), and the receipt carries it as `spellCastConsumption` (batch for a single
target, the area root for a point area, once). `REVERT_LAST_ACTION` restores the slot through the same
function, and only while the Character's Sheet stream is unchanged since the cast (a later Sheet write makes
the undo unavailable, like any Character state change). A Concentration spell starts Concentration through
`prepareEncounterActionMaintenance` (D99), so the undo restore rules there apply. Components, hands and
silence have no Sheet rule yet, so an Encounter applies none either. Each cast choice shows the spell's
components read from its compiled data (`componentsLabel`, from `spellComponentsLabel`: "V, S, M (a pearl worth at least 100 gp)"); they are display only and never enforced (D171, SPELLS-8.T10). Each cast choice also carries the spell's `castingTime` as the spell states it (D243, RULES-8.T2), short ones included, for a Character's cast (`shownBySpellId`) and for a Creature's cast of a pinned Spell (the capability's `castingTime`); a Creature action authored with no link to a Spell has none. It refuses nothing. The action drawer alone decides to show it: for minutes or hours (`isLongCastingTime`) it prints "Takes 10 minutes to cast." (`formatCastingTime`) beside the components, before the cast is committed, with no extra confirmation.
**Creature casts (current, SPELLS-33.T3c2b, T3c2c).** A Creature casts the Spells its feature-owned spell grants name, read from the Run's pins (D163), through the same cast-candidate path (`encounterCreatureSpellCasts`). `encounterFeatureActionCapabilityDiscovery` turns each cast into a feature action: a spell attack gets an `attackMechanic` and a save the `spellSaveDc`, both from the System adapter's `creatureSpellcasting`, which reads the grant's authored `spellSaveDc` (the DC its stat block states) and, in 5e, derives the spell attack bonus as that DC minus 8. A spell attack whose grant states no DC is listed unavailable. A slot cast binds `spellSlotUse` (`ownerFeatureId`, `slotKey`: the `spellSlots.levels[].id` row of its cast level, and `spellId`). An innate grant paid from a charge pool (`LIMITED_USE`, or `CAST_AT_LEVEL` with `charges`: a stat block's "3/day each") offers the spell at the grant's level (`castAtLevel` when it has one) while the pool has a use left and binds `slotKey` to the grant's `charges.id`, which keys the used count on the actor's `featureCharges`; a `CAST_AT_LEVEL` grant with no pool casts freely, and a `LIMITED_USE` grant whose pool a Creature cannot count (no `FIXED_AMOUNT`) is not offered. A cantrip binds none. The creature rest recovers a grant pool whose `resetKind` it names; a `DAILY` pool recovers on neither rest. A `grantedSpellCast` effect (Lich Legendary Cantrip, Gynosphinx Cast a Spell) lists the same casts under its own label and `featureResourceUse` cost, never a reaction spell. A cast that spends both (the Gynosphinx's legendary pool and a slot) settles both in one write: the pool through `featureResourceConsumption` and the slot through `spellCastConsumption`, the one slot receipt Characters and Creatures share. Its `owner` is `{ kind: 'CHARACTER', characterId }` (a Sheet slot, settled with the Sheet write) or `{ kind: 'CREATURE', actorId, featureId }` (`slotKey` is the row id, settled on the actor's `featureCharges`), and every reader branches on that kind. The receipt is stored on the batch for a single target and the area root for an area. `assertEncounterFeatureActionCapabilityCurrent` rechecks the cast, its slot binding and the row's remaining uses against the pins (`Spell cast is stale`), and `REVERT_LAST_ACTION` returns the slot row's or grant pool's use with the feature pool's.

A spell the Character may cast only as a ritual (a `RITUAL` spell grant the Sheet lists as castable) is not a cast action: it is listed in `unavailableActions` with `RITUAL_CAST_REFUSAL` (a ritual takes ten minutes longer than the spell's casting time, so an Encounter, which always has an initiative round, never casts one), and choosing it is refused by that name with no slot spent (D171, SPELLS-8.T11). The Sheet casts it out of play and spends no slot. A Class whose spellcasting carries `SPELLCASTING_ATTRIBUTE.RITUAL_CASTER` casts its ritual spells (`SPELL_ATTRIBUTE.RITUAL`) the same way (SPELLS-8.T14): from its spellbook when it also carries `USES_SPELLBOOK`, else from the spells it has prepared. `assembleClassRitualSources` puts each in the snapshot's `classRitualSources` as a source of its own (`createClassRitualSourceInstanceId`), apart from the Class's slot casting of that spell. The cast facts give it a `RITUAL` candidate, the Sheet lists it as a `RITUAL` source labelled "<Class> (ritual)", and the Encounter lists it under `unavailableActions` like any ritual.

### Ending a held effect and its `onEnd` grant (current, SPELLS-4.T2l-a)

`deleteCas` and `deleteMaintainedStateCas` (`encounter-persistence/effectStore.ts`) are the one place a held effect leaves encounter state, in the Convex path and the room alike. Each takes a required `removal`: `ENDED` (expiry, Concentration drop or replacement, early end, consumption, a departing source) or `REMOVED` (undo, an actor's own removal, Run completion). An `ENDED` effect whose definition carries a `MODIFIER_GRANT` `onEnd` template leaves its follow-on grant on the same holder (Haste's lethargy, `rules-runtime/encounterEffectOnEnd.ts`): a holder-anchored timed grant with an id derived from the ended effect's, created inside the tick pass so it is not ticked in the same pass. Restoring the effect (`create` with `restoredFrom`) takes that follow-on back.

### Source creature type on grants (current, SPELLS-4.T2j1, D179)

The facet predicate `SOURCE_CREATURE_TYPE` (selectable `creatureTypeIds`, System vocabulary ids) limits a grant to sources of certain creature types: the attacker for `ATTACKS_AGAINST`, the effect's origin for `CONDITION_IMMUNITY`. The grant fold keeps it a deferred requirement. `holderStateSourceQualifier` checks the grant's holder conditions when the holder is prepared and leaves the source conditions as a `sourceQualifier`, which `sourceQualifierAdmits` decides where the source is known: `prepareEncounterActionMechanics` filters `attackAgainstContributors` by the attacker's type and adds `sourceConditionImmunities` that admit it (`conditionImmunityIdsAgainstSource`). The trait `SOURCE_TRAIT` (`MAGICAL`) is decided at the same point: `conditionImmunityIdsAgainstSource` takes the System of the spell a condition comes from and adds that System's `spellCastSourceTraits` (the D&D 5e profile names `MAGICAL`), so every effect of a spell cast is magical without each path tagging it (Freedom of Movement, SPELLS-4.T2m2). Action preparation passes the System when `preparedCastsSpell` holds; `executeTargetBoundActiveRuleEffect` resolves the holder's `sourceConditionImmunities` against the effect's origin, a spell when `originLevel` is set, so spatial (a zone's held condition, which a placed zone records with its cast level), turn and repeat-save effects apply them too. Those paths do not know the origin's creature types, so a creature-type immunity still holds only at action preparation.

`SOURCE_TRAIT` (selectable `traits`: `MAGICAL`, `SILVERED`, `ADAMANTINE`; SPELLS-4.T2j2a) is the same deferred source restriction for the attack's traits: `prepareEncounterActionMechanics` passes a `GrantSource` (creature type ids plus the traits of the attack) to `sourceQualifierAdmits`. Holy Aura (attack disadvantage from any attacker on every attack domain, plus advantage on every saving throw, on chosen creatures) and Dispel Evil and Good (the same disadvantage from celestials, elementals, fey, fiends and undead) are authored from these grants; their `CLOSED_RULE` outcomes are removed. Break Enchantment and Dismissal ship as `MANUAL_ADJUDICATION` GM rulings (T2lb2b1, D187a), and Eyebite is a GM ruling the same way (its per-turn retarget is a GM ruling; see future-enhancements "Deferred rules pieces (D187a)"). Proofs: `encounterHolyAuraDispelEvilGrants.test.ts`, `sourceTraitAuthoringParity.test.ts`, and the room journey `apps/session-worker/test/nativeRoomHolyAuraDispelEvil.test.ts`.

Saving throws against a source (current, SPELLS-33.T4j, SPELLS-32.T4j): a `SAVING_THROW_MODIFIER` grant with a source restriction and no `conditionTypeId` ("advantage on saves against magic") joins no save row when the holder is prepared; neither the Character fold nor `withCreatureActiveGrantSaves` applies it unconditionally. `encounterSourceSaves` collects such grants from the holder's active effects and own features (a Character's grant fold, a Creature's `featureModifiers`) into `MovementTarget.sourceSaves`, and `withSourceSaves` merges the ones the source admits into every save row of their ability, at the same two points as `sourceConditionImmunities`: action preparation (the attacker as source, a spell cast adding `spellCastSourceTraits`) and `executeTargetBoundActiveRuleEffect` (the effect's origin, magical when it is a spell). "Against poison" needs no source: it is the POISONED-scoped save row. Magic Resistance, Gnome Cunning, Duergar Resilience (POISONED, CHARMED and PARALYZED rows plus magic), Fey Ancestry (CHARMED rows plus a `MAGICAL` `CONDITION_IMMUNITY` to unconscious) and Dwarven Resilience are authored from these options with the data helpers `advantageGrants`/`magicResistanceGrants` (creatures) and `conditionSaveAdvantageGrants`/`magicSaveAdvantageGrants`/`magicConditionImmunityGrant` (`classes/mechanics.ts`); the angelic and hellish weapons are `magicWeaponsGrants`, and Turn Resistance is description-only. Their closed rule kinds are deleted. Proofs: `againstMagicSaveGrants.test.ts`, `againstMagicSaveAuthoringParity.test.ts`.

Damage defenses and condition immunities (current, RULES-9.T10, D245): every holder has them as modifiers, never as a list of its own. `DAMAGE_RESISTANCE`, `DAMAGE_IMMUNITY` and `DAMAGE_VULNERABILITY` name `damageTypeIds`, and `CONDITION_IMMUNITY` names `conditionTypeIds`. "From nonmagical attacks" is a `SOURCE_TRAIT` restriction on the modifier (`MAGICAL`, `SILVERED`, `ADAMANTINE`; `EXCLUDE` for attacks with none of them, `INCLUDE` for attacks with one), so a feature, item, feat or spell gives it the same way. `foldGrantedDefenses` (`grantedDefenses.ts`) is the one fold: a defense against every source joins `defenses`, and one its restriction limits joins `sourceDefenses` with that restriction as its `sourceQualifier`. A Character folds it in its policy, and any other holder in `creatureGrantProtection` from its feature modifiers and active effects. `damageDefensesAgainstSource` decides the limited ones where the source is known. On a damage defense the trait asks about attacks only, in both directions: damage that is not from an attack (Fireball) meets no defense limited this way. A creature conjured from a stat block has the modifiers of `statBlock.grants`: `summonGrantFeatures` makes them a feature of a form's Creature, and `buildEncounterSummon` keeps them folded in a `CUSTOM` actor's snapshot, which `summonedActorModifiers` reads. Protection from Evil and Good (and Purity of Spirit), Stoneskin and Wind Walk are authored from these options and their closed rule kinds are deleted.

### Ending held effects by authored selection: `END_EFFECTS` (current, SPELLS-4.T2f, D174)

`END_EFFECTS` is a generic authored outcome (`effectKind: 'END_EFFECTS'`, node-map fields `endEffectsScope`, `endEffectsSelectors` and `endEffectsOriginCreatureTypeIds`; the DTO is `endEffects: { scope: 'ALL' | 'ONE_CHOSEN', selectors, originCreatureTypeIds? }`, one to four selectors, a held effect matching any). It ends the **target's own** held effects a selector matches: `CONDITION { conditionIds }` matches an effect that owns one of the conditions; `SPELL_LEVEL { limit: 'SLOT_LEVEL' | 'FIXED', level? }` (SPELLS-4.T2f1a, D182) matches an effect whose stored `originLevel` is at or below the cast's slot level, or the fixed `level`. `originLevel` is stamped on the active-effect definition from the slot a spell was cast at (`spellCastLevel`, 0 for a cantrip) and is null for an effect from no spell cast; a null never matches, and `SLOT_LEVEL` matches nothing when the action is not a spell cast. An outcome's `originCreatureTypeIds` further restricts every selector to effects whose origin creature is of one of those types. A spell-level selector with `scope: 'ALL'` ends every match automatically, with no roll; `levelCheck` (SPELLS-4.T2f1b2) adds the ability check Dispel Magic owes for higher-level effects (see "Spell candidate checks"). Lesser Restoration, Greater Restoration (charmed and petrified), and Protection from Poison (poisoned) are authored from it; their closed rule kinds are deleted. The outcome compiles to the target-only `dnd5e.end-effects-proposal` operation and, like `CANCEL_TRIGGERING_EVENT`, stores nothing: the commit does the work.

Ability-check bonuses (current, SPELLS-31.T5q-B): an `ABILITY_CHECK` `BONUS` grant takes a `domain` of `{ ability?, proficiency? }` (`PROFICIENT` for checks that add full or doubled proficiency, `NOT_PROFICIENT` for checks that add none; half is neither, and without it every check counts, RULES-10) and any scalar payload; a `PROFICIENCY_BONUS` payload also takes `rounding` (`DOWN`, the default, or `UP`) applied to `proficiencyBonus * multiplier` in `additiveAmount`. `buildCharacterDerivedRuleFacts` lists every ability-check group a check can draw from (`abilityCheckBonuses`: any or this ability, each for any proficiency or the one it names) on each skill (its effective governing ability), on initiative and on each ability's `checkBonuses`. A group that names a proficiency carries it as a fact, and `dnd5eCharacterWideBonuses` drops it when `checkProficiencyHolds` says the statistic's rank is another; `abilityCheckMinimumRoll` reads the same rule. A plain check and initiative add none. A plain check's total is `derivedStats.abilities[].check` and reaches the Sheet as `overview.abilities[].checkModifier`, which the ability roll and the ability card use; `abilities[].modifier` stays the pure modifier that saves, spell attacks and DCs read. Jack of All Trades (half, round down) and Remarkable Athlete (half, round up, Strength, Dexterity and Constitution) are authored from these options and their closed rule kinds are deleted; Remarkable Athlete's long-jump rider is description-only until the jump rule exists (SPELLS-4.T2o). Proofs: `abilityCheckBonus.test.ts`, `classFeatureOptionsAuthoringParity.test.ts`.

- **Facts:** `characterActionRuleFacts.ts` carries the authored `endEffects` on the `EFFECT` mechanic fact. The compiler, the character-action facts and the resolved mechanics all use one `actionEffectFactSchema`, so a new field on an EFFECT fact cannot drift between them.
- **Legal list and pick (server-derived):** `offerEndEffects` (`encounterEndedEffectRelease.ts`) lists the target's held effects the selectors match (`endEffectsCandidates`). `ONE_CHOSEN` resolves through `endEffectsChoice`: a sole match is auto-picked, a cast naming one of several carries it as `command.target.chosenEffectId` (an `ACTOR` target field), several with no legal pick are refused `TARGET_UNAVAILABLE`, and none raises the overridable warning `TARGET_NOTHING_TO_END` (D173; acknowledged like any other, the Action is then spent and nothing ends). There is no pause kind. The worker wiring is `apps/session-worker/src/nativeEndEffects.ts` (`planEndEffects`, `committedEndEffects`).
- **Commit:** `selectedEndedEffects` returns the ended effects plus the condition releases. Linked dependents (D172 `withLinkedDependents`) end with their effect, and a condition leaves only when the ended effects were its sole owner (`endedEffectReleases`), all in the one transaction and receipt; undo restores both. The System reads its own outcome back through `ExecutionOutcomeCapabilityAdapter.endsEffects`, so the commit stays system-neutral.
- **Origin selector (SPELLS-4.T2j2a):** `originCreatureTypeIds` narrows the candidates to effects whose origin creature (`definition.origin.sourceActorId`, kind `ENCOUNTER`) is one of the listed creature types; `actorCreatureTypeIdsOf` resolves the types from the encounter's actors and `planEndEffects` carries them to the commit. Proof: `endEffectsAuthoringParity.test.ts` and `encounterEndedEffectRelease.test.ts`.
- **Same-effect selector (SPELLS-31.T5k):** an authored `SAME_EFFECT` selector (`{ kind: 'SAME_EFFECT' }`, no fields) matches the effects the outcome's own Effect made earlier, so a new use replaces the old one. `normalizeCharacterActionMechanicFacts` resolves it at compile time to `{ kind: 'SAME_EFFECT', effectId }` (the owning Effect's id), and `endEffectsCandidates` matches `definition.authoredEffectId`. Fiendish Resilience is authored from it: a free, once-between-rests action on its user that picks a damage type (a cast pick on a `SELF` target, whose choice target carries `choiceOptions`), ends its earlier grant and grants the resistance `UNTIL_DISPELLED`. `modifierGrantEntryPlan` holds an `UNTIL_DISPELLED` grant with no counted turns and no recurrence until an `END_EFFECTS` or the GM ends it. It matches the same Effect from any origin, and it runs only in the live room (the Sheet has no out-of-Encounter feature-action command). Proofs: `featureChoiceRulingsAuthoringParity.test.ts`, `encounterEndedEffectRelease.test.ts` and `apps/session-worker/test/nativeRoomFiendishResilience.test.ts`.
- **Not covered:** a condition held without an owning effect is not ended (`CONDITION_REMOVE.sourceActiveEffectId` is required). Tag selectors (curses, ability and hit-point-maximum reductions) are not built: Remove Curse is a `MANUAL_ADJUDICATION` ruling and the selector is a future enhancement ("Curse tag ending" in future-enhancements); Dispel Magic ships with `levelCheck`; Greater Restoration's exhaustion and attunement clauses and Protection from Poison's grant clauses stay `MANUAL_ADJUDICATION` rulings in a SEQUENTIAL ruling sequence (one executable outcome plus rulings).
- **Proofs:** `endEffectsAuthoringParity.test.ts` (the SRD Lesser Restoration and a homebrew variant compile to the same plan shape), `encounterEndedEffectRelease.test.ts` (selection, pick, links), `effect-node-maps.test.ts`, and the room journey `apps/session-worker/test/nativeRoomEndEffectsSpell.test.ts`.

### Character Unarmed Strike and weapon die grants (current, SPELLS-31.T4l2, D156)

A System names its natural weapon with `defaults.unarmedStrikeEquipmentId`, an authored weapon Equipment item (the SRD's is `SRD_UNARMED_STRIKE_EQUIPMENT_ID`). `characterNaturalWeapon` (`characterRuleSnapshot.ts`) resolves it into `CharacterBuildSnapshot.naturalWeapon` and the rule facts read it beside `equipmentItems`; it is never written to `base.equipment`, so it stays out of the inventory, weight, attunement, hand and grip counts and Builder equipment choices. A System that leaves the default unset has no Unarmed Strike and no fallback. The item's attack, damage and ability modifiers are authored data (`unarmedStrikeEffect`, `unarmedStrikeAbilityModifiers`), so Martial Arts and Ki-Empowered Strikes reach it as grants on the `UNARMED` attack domain.

Weapon damage resolution (`characterActionMechanics.ts`):

- `withWeaponDie` keeps the larger of the item's die and a granted `WEAPON_DAMAGE_DIE` `SET_VALUE`, so a granted die never lowers a weapon's own die (a flat amount counts as a die of that size).
- `OPTIONAL_ABILITY_MODIFIER_BONUS` contributions are alternatives to the weapon's ability: SOURCE-scoped ones and GLOBAL ones both count as alternatives, and the best applies. Other GLOBAL ability contributions still add.
- The room compiler (`effectActionCompiler.ts`, `effectActionTestOutcomes.ts`) resolves fixed damage plus the ability modifier plus a granted die the same way, so the Character action and the room settle one expression.

### Granted-action offers (current, SPELLS-4.T2lb, D160)

A held effect's result block may carry `lifecycle.grantedActions` (generic authored data: `activation`, optional `usesPerTurn`, optional `weaponAttack`, `actionDefinitionIds` of BASIC_ACTIONs; never a spell name). The compiler stores it on the `MODIFIER_GRANT` contribution (`grantedActions`); `encounterGrantedActions.ts` reads it back from the holder's current effects (`heldGrantedActions`). The `onEnd` follow-on never inherits it.

- **Standing offers (current, SPELLS-33.T4l1, D188):** a Creature trait whose PASSIVE effect carries an `APPLY_GRANT` result block with `lifecycle.grantedActions` and **no duration** offers its actions on every turn (Goblin Nimble Escape, Spy Cunning Action). `standingGrantedActions(snapshotFeatureDefinitions(actor))` reads them straight from the actor's snapshot and returns the same `HeldGrantedAction` shape, with the trait's effect id standing in for the held effect id. A Character's passive feature does the same (SPELLS-31.T4l1: Cunning Action, Fast Hands, Vanish): `buildCharacterActionRuleFacts` collects its offers (`compiledStandingGrantedActions`) onto the server-only rule evaluation's `standingGrantedActions`, and `actorStandingGrantedActions(actor, ruleEvaluation)` is the one reader for both actor kinds. No row is stored, so the id form, the choice list (`actionChoiceReads`), `resolveGrantedAction`, the weapon-attack hold and the per-turn use keys are the held-effect path unchanged. An activated trait's grant is still timed and held. Conditions on an offer (Shadow Stealth's dim light, Aggressive's "toward a hostile creature") stay in the Feature text as GM rulings.
- **Id form:** `<basic action id>:GRANTED:<activeEffectId>:<offerIndex>` (`grantedActionId` / `parseGrantedActionId`). The basic-action prefix check still holds, so clients echo `choice.id` unchanged.
- **Resolve-time re-check:** `resolveEncounterActionSource` takes a `granted` input (held effects, this turn's spent keys and, for a Character, its rule evaluation for standing offers) and refuses a stale offer (effect ended, no longer offers that action) or a spent one. A source carries the offer's `activation` in place of the action's own, and `grantedUseKey`.
- **Allowance:** a `FREE` offer skips the allowance in `evaluateNativeLiveActionEconomy`; any other activation spends the real allowance. A `weaponAttack` offer is the Attack action's fallback when its own economy is unavailable: the attack opens a total-1 Attack action, charged to the offer's use key when the offer is `FREE`, or to the offer's own allowance otherwise (`nextGrantedAttackCharge`; SPELLS-31.T5f4: Frenzy's `BONUS_ACTION` offer spends the Bonus Action, and is refused once that is spent).
- **Ends with a held effect (SPELLS-31.T5f4, D172):** a held effect's lifecycle may name `endsWithHeldEffectId`, an authored effect id its holder must hold. `prepareRecurringActiveEffect` sets the new effect's `linkedEffectId` to that held effect (and refuses when the target holds none), so it ends whenever its parent ends: on event hooks and GM releases as before, and now also on grant-tick expiry (`planEncounterGrantTicks`) and the idle-turn check (`planIdleTurnCheck`, which keeps a dependent of an exempt effect: Frenzy stays with a Persistent Rage). The compiled activated action carries the `ON_USE` path's `holderRestrictions`, so Frenzy is offered only while Rage is held and Frenzy is not.
- **Use count:** a capped offer spends `granted:<effectId>:<offerIndex>:<use>` in the turn row's `usedOncePerTurn` (see persistence.md); the commit spends it and an undo restores it.
- **Options of a granted action (current, SPELLS-31.T4l2b, D156):** a Feature's `GRANTED_ACTION_OPTION` modifier (`ADD_OPTION`, param `grantedByEffectId`, payload `optionEffectId` and `label`) names a sibling passive `ON_HIT` Effect as an option of the attacks of one granted action's authored Effect. `collectOnHitRiders` turns a named Effect into a rider with a `FREE` optional cost (`OptionalOnHitAuthored` kind `FREE`: no spend, one choice per hit) and the modifier's label, and carries `grantedByEffectId` onto the merged entries' `optionalRider`. The Worker offers it only when `openGrantedAttackEffectIds` (the weapon-attack offers with a use left, as authored Effect ids; a standing offer is its own id) names that Effect, so a strike counts as a Flurry strike while an unspent Flurry offer is held. Open Hand Technique authors three such options (Dexterity save or prone, Strength save or pushed, no reactions) with no named-feature code; its push is `EXACT` 15 ft as Charge's is, not `UP_TO`. **Deferred edge case (GM ruling):** a normal attack made after using the Flurry strikes early, while an offer is still unspent, also receives the options.

### Owner-derived control (current, SPELLS-4.T2v2a1)

The actor contract (`owner` on a Run actor, ownership resolved by `actorOwnerChain`, control never copied) is
recorded in persistence.md "Owned Run actors". The rules-runtime side is the player projection:
`playerControlsActor(actor, viewer, actors)` and `playerSeesActor(actor, viewer, actors)` take the Encounter's
actor list so a player who controls an actor's owner controls, and sees, the owned actor. The GM projection carries
`owner` on each actor. Nothing here is System-specific: the economy an owned actor spends is named for the
concept (the owner's economy) and a System's data picks the action type (T2v2a3).

### Delegated attacks (current, SPELLS-31.T4v2a, D156)

A `DELEGATED_ATTACK` `ENABLE` modifier (`{effectIds}`) lets a creature the holder summoned with one of those effects
attack with its reaction in place of one attack of the holder's Attack action. The `RESOLVE_ACTION` command names
the attacker as `actorId` and the holder as `delegatingActorId`; the turn check uses the holder.
`encounterAttackDelegated` (`encounterDelegatedAttack.ts`) decides the grant from the owner link, the holder's
active carrier effect and the holder's grant fold. The session worker refuses unless the prepared action is a
creature attack roll. The economy step charges the attacker's REACTION and the holder's Attack action (replacing an
attack, ACTION 1). The holder's spend travels as `delegatingActorSpend` on the receipt batch:
`actionCommitPersistence` applies it, `actionRevert` returns it, and it is part of the currentness checksum only
when present, so existing pins are unchanged. Contests and system triggers refuse a delegation.

The action-choices read lists each delegated attack under the holder (SPELLS-31.T4v2b): an entry with
`delegateActorId` set, carrying the delegate's attack, its `attackSlot` and warnings read from the holder's Attack
action. The Actions drawer sends such an entry with `actorId` the delegate and `delegatingActorId` the holder,
measures from the delegate's token and offers no optional rules. The room stays the only admission check.

A `SUMMON` manifest may author `cannotAttack` (SPELLS-34.T4; the SRD familiar does). It compiles onto
`summonPlacement.cannotAttack`, and `buildEncounterSummon` keeps it in the actor's `body`, on a form summon too;
`encounterActorCannotAttack` is its one reader. Such an actor offers no attack as a reaction
(`encounterReactorCandidates`) and no opportunity attack (`buildEncounterMovementReactionFacts`). A summon with its own
turn (`turnTiming`, D200) is the current actor on it, so the room refuses its own attack roll there
(`SOURCE_REQUIREMENTS_NOT_MET`, `nativeEncounterRules`) while a delegation is its owner's attack and still resolves
(SPELLS-35.T5).

**Own initiative at the cast (current, SPELLS-35.T5, D200).** A summon authored `OWN_INITIATIVE` rolls its initiative as it
is conjured into an ACTIVE Run: `rollSummonInitiative` runs the Run's pinned `ACTOR_ROLL` policy graph in `AUTO_ROLL`
through the one initiative score path, whatever the Run's evidence mode, and the cast never pauses on it. The roll
(`initiativeRoll` on the summoned token) seats the actor through `insertReinforcementInitiative` by score and posts its
Initiative card. Cast into a PREPARED Run it rolls nothing: it joins the start cohort. A summon the policy cannot score
by one automatic `1dN` (a manual Run, a non-`ACTOR_ROLL` procedure) is seated behind its owner. A stat-block summon (a `CUSTOM` actor with an owner) is bound by the D&D initiative adapter with the Dexterity modifier of the stat block its cast resolved (0 when it names none); a GM-made custom actor still rolls by hand. A summon's turn comes from its authored `turnTiming` alone, never from what it can attack with.

### Summon placement (current compile only, SPELLS-4.T2v2a2a)

A spell whose one ON_USE outcome is a timed `SUMMON` manifest with a stat block compiles to `compilation.summonPlacement`
on the v5 `CHARACTER_ACTION` entry (`compileSummonPlacement` on the System adapter; dnd5e: `effectActionSummons.ts`):
`{ summonOutcomeId, label, statBlock, entry }`. `entry` is a lasting carrier plan (no contribution, the same shape as a
zone's lasting entry) that carries the duration in turns and the Concentration the cast opens, and `executionPlan` is
its frozen graph. It is exclusive with `zonePlacement` and `choice`. A summon that authors `behaviors`, an
attachment or shape, a lifecycle, no stat block or no bounded duration is refused and the action goes manual. Current (SPELLS-4.T2v2a2c1): the choice is a POINT cast target whose cube is the stat block's size in feet
(`sizeSpaceFeet`), and `evaluateEncounterSummonTarget` validates it on the server: range from the caster and sight
are overridable warnings like an area origin; a free square is a hard refusal (`SPACE_OCCUPIED`) when the stat block
`occupiesSpace`; a stat block with no modelled size is refused (`UNSUPPORTED_SUMMON`). The planner treats the cast as
a zone placed at the point with nobody caught, and `buildEncounterSummon` makes the CUSTOM actor (`owner` = caster,
no controllers of its own, hit points from `summonHitPoints` against the caster's effective maximum: the caster's
movement target's `effectiveMaximumHitPoints`, which is a Character's Sheet maximum and another actor's Run maximum,
SPELLS-4.T2v2b).
Current (T2v2b): a summoning cast that opens Concentration carries its `maintenanceTransition` on the area root beside
the carrier `sourceGrantTransition`, with no placed zone.
Current (a2c2): a revert of the cast removes the conjured creature (see persistence). Current (a2c3): the cast creates the carrier effect on the caster from the compiled summon entry (`prepareNativeSourceEffect`), with the summon's duration and Concentration (`prepareEncounterActionMaintenance` names the summon's policy), and `buildEncounterSummon` sets `owner.sourceEffectId` to it. Removal at every end is the persistence sweep.
Current (a3c, D190a): `buildEncounterSummon` keeps the stat block's body in the actor snapshot (`body`:
`damageabilityKind`, `occupiesSpace`; `summonBody` fills the defaults: damageable, no space). `encounterActorBody` is its
one reader; an actor without a body (Character, Creature) is damageable and fills its space. An INVULNERABLE body takes
no damage in the one settlement fold (`foldCharacterMechanicsApplications`, `invulnerable`): each damage settles as
IMMUNE at 0 and later hit point changes are rebased, so the batch plan, the spatial evidence and turn effects agree. A
body that does not occupy its space neither blocks voluntary movement through or into it
(`discoverEncounterMovementPassage`) nor counts in the placement overlap check (`evaluateEncounterSummonTarget`). Drag
arrival, teleport and return to play ask the same through `encounterTokenOccupiesSpace` (a token bound to no actor occupies).
SPECIAL damageability is the GM's to adjudicate.

**Form summons (current, SPELLS-34.T3a).** A `SUMMON` may author `forms` (System Creatures, `maxTargets` 1) and
optional `creatureTypeIds` instead of a stat block; exactly one of the two is required. It compiles to the forms
variant of the placement union, `{ summonOutcomeId, label, entry, forms: [{ id, label, creatureId }], creatureTypeIds }`
(forms in authored order, types sorted); readers narrow with `'statBlock' in placement`. A summon may also be untimed:
its carrier has `initialRemaining: null` and `recurrenceStage: 'NONE'`, so it lasts until the creature drops to 0 hit
points or the carrier ends otherwise; an untimed summon may not hold carrier offers. The POINT choice lists
`summonForms` and `creatureTypes`, its cube the System's default size (the room checks the chosen Creature's real size),
and the POINT command carries `formId` and `creatureTypeId`. Preparation (`readSummonBody`, Session Worker) refuses a
missing or unknown form, a missing or unoffered type, a type for a summon that offers none and a form for a stat
block summon (422 `TARGET_UNAVAILABLE`). `buildEncounterSummon` takes a body union: `STAT_BLOCK` makes the CUSTOM actor
above; `CREATURE` makes a CREATURE actor from the corpus Creature (`readFormCreature`), owned by the caster, with the
chosen type replacing `payload.creatureTypeId`. `formSummonStats` (Encounter side) reads that Creature's stat block, and
`resolveSpellSummonStatBlock` takes those values as `formStats`, so the Sheet-reachable resolver imports no Encounter
module. They are the values the owner's Sheet lists, and the Run actor stays the only record of its hit points.

**Inline stat block forms (current, QUALITY-15.T3x2).** A summon form is exactly one of a System Creature
(`creatureId`) or an authored `statBlock`, which, beside the stat block summon's fields, may author a
`creatureTypeId` and `attacks` (melee: attack bonus, reach, damage type, dice). The compiled form carries whichever it
authors. `summonFormCreature` (`spellSummonFormCreature.ts`) is the one builder of the Creature such a form is: its
ability scores, hit points and speeds, a natural armor bonus that makes the System's armor class formula reach the
printed armor class (a printed class below what the scores give is refused), and one Creature action per attack, in the
shape a corpus melee attack has, so the summon attacks through the same creature attack offers. `summonFormActorCreature`
wraps it in the CREATURE snapshot a System Creature would pin (the form's id is the actor's `sourceId`, revision 1, rule
facts from `compileInstalledCreatureRuleFacts`); the Worker plan (`readSummonBody`) calls it, and the Convex Sheet
command (`sheetCommands`) calls `summonFormCreature` for the stats it stores. Values of a form's stat block are fixed:
an expression that reads the caster is refused when the form is built. Defenses and senses of the stat block are not yet
carried onto the Creature (they are text there, not System ids). The Sheet's persisted summon `form` names the picked
form by `formId`. Animate Objects is five such forms (sizes of ten, ten, five, two and one objects).

**Sheet summons (current, SPELLS-34.T1, D190).** A summon cast from the Sheet outside an Encounter reads the same plan.
`compileCharacterSpellCasts` (`character/characterSpellCastActions.ts`) is the one compile of a Character's casts: build,
capability discovery and entry-point compile. The Encounter's movement targets and the Convex Sheet command both call
it. `sheetSpellCastSummonPlacement` picks the plan for the cast's spell and level. `buildSheetSpellSummon` and
`buildEncounterSummon` share `summonHitPoints`. The Sheet entry is `state.spellSummons[]` (play state; see
[persistence](persistence.md)). It stores only the stat block values the cast resolved against the caster at cast time:
size, armor class, ability scores, speeds, passive Perception and maximum hit points, never the plan's expressions.
A stat block with no hit points (Spiritual Weapon, Mage Hand) stores no hit point pool: the entry has neither
`maximumHitPoints` nor `currentHitPoints`, the Extras item no `hitPoints`, the row no hit point control, and
UPDATE_SHEET_EXTRA refuses hit points for it (SPELLS-4.T2v2b). The
shared `CharacterSpellSummonState` owns the shape, and the schema is typed against it. The Sheet projects it as an Extras item of kind `SPELL_SUMMON`, and
UPDATE/REMOVE_SHEET_EXTRA edit and dismiss it.

- A summon whose plan maintains Concentration is the Sheet's Concentration. The overview shows it when no carried
  effect does. END_CONCENTRATION, a new Concentration cast and the caster dropping to 0 hit points each end it.
- A summon with a hit point pool ends at 0 hit points; any summon ends on a long rest.
- A timed summon stays until it is dismissed or the caster takes a long rest.
- Attacks are SPELLS-34.T2.

### Effect offers: moving a held effect (current, SPELLS-4.T2d2, D160)

`grantedActions` offer a basic action to the effect's holder; `lifecycle.effectOffers` is the second offer family, made to the effect's **source** (or holder) about the effect itself. Generic authored data, never a spell name: `{ kind: 'MOVE_HELD_EFFECT', offeredTo: 'SOURCE' | 'HOLDER', when: 'HOLDER_AT_ZERO_HP', activation (not REACTION or FREE), range { amount, unit } }`, at most 4, `APPLY_GRANT` only. The compiler stores it on the `MODIFIER_GRANT` contribution (`effectOffers`); the `onEnd` follow-on never inherits it. A later kind (T2lb2's `REPEAT_SOURCE_PATH`) is one more `kind` in `packages/schema/src/effects/effectOffer.ts`; discovery, the listing and the pick envelope do not change.

- **Discovery (pure, `encounterEffectOffers.ts`):** `effectOffersFor` finds the offers an actor is made by scanning the Run's effects by holder (effects are indexed by holder, not source, so the read is every actor's effects: actors x `MAX_ACTIVE_RULE_EFFECTS_PER_OWNER`, `readActiveEffectsByActorId`). `liveEffectOffers` keeps those whose `when` holds on the holder (`zeroHitPointActorIds`); `resolveEffectOffer` is the stale-offer check the pick and the commit both run.
- **Zero hit points, not defeated:** `HOLDER_AT_ZERO_HP` reads 0 current hit points (`readZeroHitPointActorIds` in Convex; the holder's movement target in the room). A dying Character at 0 is at 0 but not defeated, and its holder's mark is offered; a defeated creature is at 0 too. The new holder must not be defeated and not the old holder.
- **Listing:** `effectOffers[]` on the action choices response (`effectId`, `offerIndex`, `kind`, `holderActorId`, `activation`, `range`, `warnings` of the offer's activation).
- **Pick:** `MOVE_HELD_EFFECT` (`planNativeLiveMoveHeldEffect`): current actor, controlled, no pending occurrence; a stale offer is refused `SOURCE_REQUIREMENTS_NOT_MET`, a defeated or old-holder target `TARGET_UNAVAILABLE`. The new holder is held to the offer's range by `evaluateEncounterActionTargetPolicy` over `effectOfferTargetPolicy(range)` (any single creature within the distance; warnings, including `TARGET_RANGE_UNCHECKED` without a Scene, are acknowledged like the activation's through `spendNativeHolderActivation`'s `extraWarnings`).
- **Commit:** `persistEncounterMoveHeldEffect` re-derives the offer from the stored effect and the Run's hit points (the room's plan is trusted only for economy and warnings), `deleteCas` with `removal: 'REMOVED'` (no `onEnd` follow-on, maintained state untouched), then `create` with the same id, definition, lifecycle (remaining ticks) and `maintainedEffectStateId` under the new owner. `requireDefinitionOwner` checks only ENCOUNTER-scope provenance, so a different owner in the same Encounter is accepted; the per-owner effect cap and the Concentration dependent cap are re-checked by `create`.

#### Repeat offers: `REPEAT_SOURCE_PATH` (current, SPELLS-4.T2lb2a, D166)

The second `lifecycle.effectOffers` kind lets the effect's **source** repeat one of the spell's paths on the effect's holder (Heat Metal's repeated damage) without recasting.

- **Authoring:** `{ kind: 'REPEAT_SOURCE_PATH', activation, pathIds, effect }`. The compiler keeps only the offer's `pathIds` in a copy of the authored Effect and sets its invocation activation to the offer's; the stored copy reuses `effectDtoSchema` (no parallel shape). Heat Metal authors it on a **carrier** path (`repeatCarrierPath`): an item-bound `APPLY_GRANT` with no modifiers that ends on `ON_CHOSEN_ITEM_RELEASED`, lasts the Concentration and is a maintained dependent of it. The 1-round disadvantage grant is unchanged.
- **Frozen at cast:** `frozenRepeatOffer` (`encounterActionEffectPlans.ts`) rewrites the stored offer's save to `FIXED_DC` with the DC the cast settled (`d20.defenseOrDc`), or the caster's spell save DC at the cast when the cast forced no save of its own (Call Lightning, QUALITY-15.T3y3; `preparedSpellcasting` in `encounterPreparedSpellCast.ts`), and records the cast level as a sibling `castLevel` (D166 words it as converted rows; a sibling lets the compiler's own scaling rows select, with no second scaling path). The repeat therefore never reads the caster's stats or slots as they stand later.
- **Action source:** `REPEAT_PATH` (`encounterRepeatPathAction.ts`), id `<actorId>:REPEAT_PATH:<carrierEffectId>:<offerIndex>`. `resolveEncounterActionSource` resolves it from the holder's live effects and compiles the offer's frozen Effect (`compileEffect` then `bindEncounterEffect`); a missing carrier or offer is stale. `featureActionMechanic` supplies `spellCastLevel`, the activation and `save.dc`, so the repeat runs the normal capability pipeline: no slot, no new Concentration.
- **No new pending arm:** the repeat is an ordinary `RESOLVE_ACTION`; its `ENCOUNTER_ACTION` pending replays the command and the repeat id re-resolves from live effects at each replay.
- **Pick:** `effectOffers` lists it (`kind: 'REPEAT_SOURCE_PATH'`, `actionId`); the client starts that action id. `nativeEncounterRules` refuses a target other than the holder (`TARGET_UNAVAILABLE`). The web repeat row is the tabletop drawer's effect-offer row (`CampaignTabletopEffectOffers.tsx`, `effectOffers.model.ts`).
- **Held or worn:** `encounterItemInstanceIdsOnActor` is now "held in hand or worn", so a carrier bound to worn armor outlasts a drop that cannot happen. The activation aspect (`compileDnd5eActivation`) admits a `BONUS_ACTION`, so a `BONUS_ACTION` saving throw (a repeat's charge) compiles through `activatedAction`.
- **Node maps:** `LOCAL_COLLECTION` sources take `up` (ancestors, nearest first) so the offer's `pathIds` select from the path list several groups up.
- **Carrier kinds (SPELLS-4.T2n2, D181):** a repeat offer on a grant with no chosen item is an ordinary grant's offer: `modifierGrantPlan` plans it (an offer counts as grant content) and the generic modifier-grant path freezes it, so an attack's carrier works (Vampiric Touch). Only a chosen-item grant takes the Heat Metal rider (`effectActionRepeatCarrier.ts`: save, bound to the item, ends on release). An attack grant authored alike on the hit and the miss applies on either result; two grants on hit results are still refused.

- **Sibling Effect and invocation target (current, SPELLS-4.T2v, ruling A):** an offer names either `pathIds` of its own Effect or an `effectId` of a sibling Effect of the same subject (whole, with its own invocation: Flame Blade's melee spell attack), never both. `target` is `HOLDER` (default; absent means HOLDER, so Vampiric Touch and Heat Metal are unchanged) or `INVOCATION`: the repeat then runs against the targets the re-run invocation picks, and `nativeEncounterRules` skips the holder-only refusal. The compiled capability carries `target`; the listing exposes it. A sibling a repeat offer re-runs is not a cast of its own, so `compileSpell` leaves it out of the compiled spell's castable Effects (it lives in the offer). An attack repeat (the re-run invocation's trigger is an attack kind) freezes the cast level and the caster's spell attack bonus (`attackBonus`, from the cast's `derivedStats.spellcasting`; no DC) on the offer, and the capability carries it as `attackMechanic`, so `featureActionMechanic` supplies the attack-modifier fact as it does for any action; advantage and disadvantage still come from the attacker's live state when the repeat is made. SPELLS-4.T2v2a3 reuses this for the summon's attack. The offer stays System-neutral (no spell, weapon or class names); Spiritual Weapon's summon token (SPELLS-4.T2v2) reuses it.

- **Measured from a conjured creature (current, SPELLS-4.T2v2a3a, D190a):** an offer's `origin` is `ACTOR` (default; absent means ACTOR) or `CONJURED`. The offer's source still acts and pays; only the token range and flanking are measured from changes. `repeatOfferOriginActorId` names the creature: the actor itself, or for `CONJURED` the creature whose `owner` is (`actorId`, carrier effect id); `encounterActionOriginActorId` resolves it from an action id, and a non-repeat id is always its actor. The listing sets `originActorId` on a choice whose origin is another creature and leaves out a `CONJURED` offer with no such creature. The Scene read (`readEncounterActionOriginActorId` in `actionSceneInputs.ts`) is keyed by the command's `actionId` (`actionSceneRequestDtoSchema.actionId`), so the preview, the room plan, the commit, the pending replay and the contest re-read all bind the same source token: a `CONJURED` repeat must send the conjured creature's token and every other action its actor's, or the read is stale. The summon carries the offer on its carrier: a summon cast's second ON_USE outcome is an empty `APPLY_GRANT` that holds only the block lifecycle's `effectOffers`, with the summon's duration and an end-of-turn tick on the holder; `compileSummonPlacement` plans the summon entry from it (`modifierGrantEntryPlan`), and anything else on that grant is refused.
- **Free cast-turn use (current, SPELLS-4.T2v2a3b, D190a):** a repeat offer may author `castTurnUse: 'FREE_ONCE'`. The cast freezes the Run's `turnSequence` onto the held offer as `castTurnSequence` (`frozenRepeatOffer`, fed by `prepareEncounterActionEffectPlans`' `turnSequence`), and the stored schema requires both or neither. `repeatOfferFreeUseKey` returns the once-per-turn key `repeat-free:<effectId>:<offerIndex>` only while the Run is in that turn (`turnSequence` equal and a current actor: between turns nothing is spent) and the key is unspent; the offer goes only to its source, so only the caster takes it. When it holds, `discoverEncounterRepeatPath` charges the repeat a `FREE` activation and the REPEAT_PATH source carries the key as `grantedUseKey`, which the worker spends through `spendTurnUses` exactly like a granted action's (D160), so `REVERT_LAST_ACTION` restores it. An area repeat (Call Lightning's bolt, QUALITY-15.T3y3) resolves through the same offers (`loadCasterActionSource` in `nativeAreaPreparation.ts`), and its area commit carries the key as `turnUses` (`sourceGrantedUseKey`), which `persistEncounterAreaCommit` spends the same way. Any other use is charged the authored activation. The choice listing shows `activation: 'FREE'` while the free use is open.
- **Free repeat with uses per turn (current, QUALITY-15.T3y7):** a repeat offer may author `activation: 'FREE'` only with `usesPerTurn` (1-10), and no other offer is free (`checkEffectOfferActivations`, `compileLifecycle`). `repeatOfferFreeUseKey` returns the first unspent of the keys `repeat-free:<effectId>:<offerIndex>:<n>` only in the turn of the actor taking it (the source), so its uses come back once a round; with none left `discoverEncounterRepeatPath` refuses the repeat and the choice listing omits it. The key is spent like the free cast-turn use above. Tree Stride's 500-foot step is a free repeat of a sibling Self TELEPORT (`SPECIFIED_POINT`) Effect, so it grants the teleport allowance the player's move then spends; the trees themselves are a GM ruling (`MANUAL_ADJUDICATION`).
- **Counted uses (current, SPELLS-4.T2n3):** a carrier with a path `lifecycle.uses` (Goodberry's ten berries) holds `lifecycle.remainingUses`; each settled repeat spends one (`settledCountedUseSpend`, beside the decoy strike: `spentUseGrants`, the Mirror Image lifecycle CAS) and the last ends the carrier (`consumedGrants`). Undo restores either. A carrier with no count is never spent. `spentUseGrants` holds at most two (a decoy strike and a repeat).

#### Damage-derived heal: `HEAL` `valueKind: 'DAMAGE_DEALT'` (current, SPELLS-4.T2n2, D181)

A HEAL sized by a whole positive fraction, rounded down, of the damage a sibling DAMAGE outcome on the same path dealt, aimed at the source. Resolution has two stages: the interpreter emits a `DAMAGE_DERIVED_HEAL` application read from the damage node (`damageSizedOutcomeGraph`, shared with the hit point maximum reduction); `prepareNativeActionMechanicsBatches` turns it into a HEAL on the source. Undo restores the source's hit points (Character `healedFromCurrentHitPoints`, Creature `updateActor`). Further heal value kinds extend `HEAL_VALUE_OPTIONS` and `healOutcomeFields.ts`.

Initiative is application policy over typed rules evidence. Campaign settings select an allowed
UUID-backed policy and tie resolver for future Encounters; admission freezes the exact policy and graph
documents (System v3/v4 defaults, or a Campaign override whose sources the Campaign's Rules Catalogues
enable) with one snapshot checksum. A System without a default and a Campaign without an override
produce no automatic policy, and the Run uses an explicit `MANUAL` round. Optional-combat settings use the
same current-selection, frozen-run boundary with a separate checksummed snapshot; see
[D&D optional combat](dnd5e-optional-combat.md).

A policy document selects a procedure (`ACTOR_ROLL`, `ACTOR_SCORE`, `SIDE_ROLL`, `DECLARED_ACTION_ROLL`)
and cadence (`ENCOUNTER_START` carries the settled order into later rounds, `EACH_ROUND` evaluates a
fresh round), and pins an evaluation graph, a bounded order-choice graph and bounded tie resolvers.
Graphs supply facts and scores; the application orders results and invokes the pinned resolver.
Unresolved ties go through the order-choice graph, never an application tiebreak.
**Speed Factor (current, ENCOUNTER-4.T1).** `INITIATIVE_POLICY` is a union on `procedure`: only the `DECLARED_ACTION_ROLL`
variant carries `declarationModifiers`, the authored table of size and per-declaration factors
(`initiativeDeclarationModifier`, `encounterInitiativeDeclarationModifier.ts`; no System code holds a table). The compiler
reads sizes and factors from the frozen policy, and the `GM_ADJUDICATED` request lists the policy's `factorIds`. The seeded SRD
policy (`source-data/srd/initiativePolicies.ts`, selectable like optional combat) settles a tie by the higher Dexterity score
(D&D fact `initiative.dexterity-score`, one attempt) and leaves a still-equal tie to the table's order choice. A declared actor's
action and spell admission refuse any other action with `UNDECLARED_ACTION`; basic actions stay unenforced (see
future-enhancements).

Lifecycle order: `START` creates a `PREPARING` round, evaluates the policy, resolves ties and choices,
activates the first participant, then enters that actor's `START_OF_TURN`. At an `EACH_ROUND` wrap the
outgoing `END_OF_TURN` settles before the next round is evaluated. While evidence or a choice is pending,
the root command keeps one Encounter occurrence at an unchanged version. Every preterminal phase
(outgoing effects, the proposed round, incoming Recharge, the incoming Character's death save) stays non-mutating until the terminal commit
re-validates and applies it atomically, so a pause leaves aggregate state unchanged. One Campaign has at
most one `ACTIVE` Encounter Run.

Reordering applies after any pending decision resolves. A newly improvised actor acts in the current round
only if its rolled position is after the current actor; preplanned hidden actors already occupy the order.
Modules: `encounterInitiative*` (graph execution, score batches, tie and order resolution, staging,
state settlement), `encounterTurn*`, `encounterRechargeLifecycle`. The room's ordering and delivery are in
[live sessions](live-sessions.md).

## Chosen pool spend (current, SPELLS-31.T4f2a)

A `HEAL` outcome with `valueKind: 'RESOURCE_SPENT'` restores `amount` hit points for each unit the
user spends from the action's `resourceUse` pool. It is the generic option behind Lay on Hands (a
`CLASS_LEVEL` pool, multiplier 5, one point per unit); any pool feature can author it.

- The player chooses the units: `RESOLVE_ACTION.spentUnits`, offered as `chosenSpend: { unitCost, max }`
  on the action choice (`character/characterChosenSpend.ts`, shared by the choices
  read and the planner). The command must send `spentUnits` exactly when the action spends a chosen
  amount.
- `prepareNativeCharacterActionState` spends `cost x spentUnits` from the pool and refuses more than
  remains. The compiler binds `dnd5e.spent-heal-amount` (per-unit amount x units) into the `SPENT_HEAL`
  outcome's heal proposal. Spend and heal commit and undo together.
- SPELLS-31.T4f2b adds no code: Lay on Hands' undead/construct exclusion is the generic single-target
  `excludedCreatureTypeIds` (an overridable `TARGET_CREATURE_TYPE_EXCLUDED` warning), and its cure
  is a second action on the same pool with a fixed `resourceUse.cost` of 5 and an `END_EFFECTS`
  outcome (no chosen amount). It ends the poisoned condition; a disease has no condition to end yet.

## Caster-divided pool heal (current, SPELLS-31.T4f2c)

A `HEAL` outcome with `valueKind: 'POOL'` and `splitKind: 'CASTER_DIVIDES'` is a pool the caster
hands out among the creatures a `CHOSEN_CREATURES` action reaches. `splitCeiling` (a fraction) caps
what each creature may be restored to as a share of its hit point maximum. Preserve Life is authored
from these core options; nothing in code names it.

- The pool resolves like any `POOL` heal (here five per cleric level). The resolved mechanic carries
  `split: { ceiling? }`, and `dividedHealOf` reads `{ total, ceiling? }` from it. The action-choice read
  offers that as `dividedHeal`.
- The caster divides: the ACTORS target carries `healShares: [{ actorId, amount }]`. The Worker planner
  (`planNativeLiveEncounterActorsAction`) refuses, through `refuseHealShares`, a chosen creature without
  a share, shares past the pool, or a share past a creature's ceiling (room = floor(max x ceiling) -
  current). It never clamps.
- Each target's preparation passes its share as `dividedAmount`; the compiler binds it as that
  target's `SPENT_HEAL` amount, the same outcome and fact the chosen-spend path uses. Temporary hit
  points and bonuses are not allowed with a split.
- The action's `resourceUse` is spent once for the whole use, so one undo restores every share and the
  charge. Creature-type exclusions are the target filter's `excludedCreatureTypeIds`.
- Mass Heal (QUALITY-15.T3d) authors the same option on a spell: its 700-point pool carries
  `splitKind: 'CASTER_DIVIDES'` ("divided as you choose among any number of creatures"), so it
  compiles as `SPENT_HEAL` like Preserve Life.

## Bonus-amount heal (current, QUALITY-15.T3d)

A non-temporary `FIXED` `HEAL` with amount 0, no scaling and `bonuses` is a heal its own bonuses give
(Wholeness of Body: three times the monk level). The compiler's `RESOLVED_HEAL` outcome binds
`dnd5e.resolved-heal-amount` into the heal proposal; `resolvedHealAmountFacts` reads the one resolved
row, which the Sheet resolves to a whole number (`characterActionMechanics.ts` `resolveOutcome`), and
refuses any other row as invalid input. A heal with a base amount, scaling or a temporary amount keeps
its own paths. The same change lets a willing list pair with a timed GM ruling (Water Walk), since
the ruling is what a willing creature accepts.

## Which slot a spell-slot cast candidate may spend (current, SPELLS-8.T17)

`evaluateDnd5e2014CharacterActions` decides each spell cast candidate's availability from the slots it may
spend. A spell whose effects read the level it is cast at (`readsCastLevel`, the same fact `getSpellCastLevels`
uses to offer one candidate per owned higher slot level, D126) spends a slot of exactly the candidate's level: once
those slots are spent its base candidate is `SPELL_SLOT_EXHAUSTED`, never a higher slot, because the cast resolves
at the candidate's level. Any other spell's base candidate may still fall back to the lowest higher slot with a use
left. Nothing is decided by spell name.

## Spell slot exchange (current, SPELLS-31.T5j)

A `SPELL_SLOT_EXCHANGE` outcome on a Character self action recovers or converts spell slots. It
has three modes:

- `RECOVER_SLOTS` has a level budget scaled from the class level (`divisor` and `rounding`) and a
  `maximumSlotLevel`. It is used by Arcane Recovery and Natural Recovery.
- `SLOT_TO_RESOURCE` turns one slot into pool points equal to its level.
- `RESOURCE_TO_SLOT` spends authored `costs` per slot level to create one slot. Font of Magic uses
  both pool modes.

`resolveSpellSlotExchange` (`systems/dnd5e/characterActionMechanics.ts`) resolves the outcome onto
the action mechanic. The pool modes need exactly one RESOLVED pool matching the authored `chargeId`,
or the outcome resolves to nothing.

The Sheet and room command is `EXCHANGE_SPELL_SLOTS { actionId, selection }`. Its selection is
`SLOTS { slotKeys }` or `SLOT_LEVEL { slotLevel }`. `planSpellSlotExchange` (`systems/dnd5e/spellSlotExchange.ts`)
is the one validator: the reducer applies its plan, and `getSheetCommandResourceUsageUpdate` writes
its pool use. A recovery spends the action's own charge. A pool-mode action spends no charge of its
own and no Bonus Action.

The exchange is a Sheet command in and out of an Encounter, never an encounter action (QUALITY-15.T3q
ruling). The effect compiler refuses a `SPELL_SLOT_EXCHANGE` outcome as a classified `GAME_RULE`, so
the action is not offered through `RESOLVE_ACTION`. In an Encounter, the Bonus Action that Font of
Magic takes is not spent automatically; the table tracks it.

A created slot is stored as `spellSlots[].created`. The slot table adds it to that level's total,
and a long rest clears it. Sorcerous Restoration, Eldritch Master and the short-rest timing of the
recoveries are GM rulings (D156).

## Effective maximum hit points

Effective maximum hit points is one computation (`character/hitPointMaximumReductions`) that subtracts a
Character's active reductions, never below 0. Encounter Character targets, the Sheet projection and the
rest preview all use it. Hit points clamp to the reduced maximum. The Character row's stored
`maximumHitPoints` is the maximum before reductions; row readers subtract reductions through
`characterMaximumHitPoints` in `packages/encounter-persistence`. A reduction's `recoveryTags`
(`schema/effects/hitPointMaximumReduction`) always include `RESTORE_HIT_POINT_MAXIMUM` and may add
`LONG_REST`; a long `COMPLETE_REST` deletes the latter. The contribution freezes `sourceLabel` and
`sourceHidden`; only the GM's Sheet view shows a hidden source's label
(`projectCharacterSheetForViewer`). A Creature at a 0 maximum has 0 hit points and is defeated; a
Character only drops to unconscious.

## One effect held more than once (current, RULES-7)

The same effect on a holder more than once from separate uses does not add to itself: only the most
potent copy counts, and another takes over when it ends. Nothing is stored. Every row stays, and
`countingModifierGrants` (`character/activeEffectGrantTotals`) decides at read time which modifiers
count, so the takeover needs no event.

- **What competes.** `BONUS`, `PENALTY`, `MULTIPLY`, `ADD_BONUS_DIE`, `ABILITY_MODIFIER_BONUS` and
  `OPTIONAL_ABILITY_MODIFIER_BONUS` modifiers of a `GLOBAL` grant, or of a grant bound to an item. An
  ability modifier bonus reads its value from the holder, so its copies are equal and the first held
  counts. Other kinds already resolve without adding (the widest speed, one
  advantage, the highest movement cost multiplier) and are untouched. Scalar reductions (Life Drain,
  Strength Drain, corrosion) are not modifier grants and stay cumulative.
- **What a copy is.** The same authored Effect's same modifier on the same bound item, alike in
  everything but its strength: grant id, kind, value domain, domain, restrictions, scope and the rest
  of its payload. So the two picks of one grant (two skills, two damage types) both count, the
  several modifiers of one grant never compete with each other, and two copies always apply to the
  same rolls: a stronger copy cannot hide a weaker one that applies where it does not. A row's own
  modifiers never compete; its nth copy of a modifier meets another row's nth.
- **Most potent.** A flat amount or length by its size, a fraction by how far it is from 1, dice by
  their average. Equal copies keep the first held.
- **Where it is read.** Each fold passes the filter it reads by, so the comparison comes after the
  fold's own applicability: Creature and Character totals (`activeBonusGrants`,
  `withCharacterActiveGrants`), speed fractions (`withActiveGrantSpeeds`), rolled dice
  (`activeRolledDieGrants`) and critical rules. A read that is relative to a source (Hunter's Mark's
  die for its own Ranger) filters the rows to that source first, so each source's copy counts for
  that source.
- **Dice spent on use.** The die that is rolled is the row that is spent. A die rolled with the
  check (Guidance) is spent by `testSpends` (`events/encounterEventHooks`), which reads the same
  rule over the holder's effects; a die offered after the roll (Bardic Inspiration) is spent by the
  offer's effect id. The weaker die is then the one offered.
- **Hit points.** `createdHitPointMaximumRaise` raises current hit points only by what a new grant
  adds to the maximum: nothing for an equal second Aid, the difference for a stronger one. When the
  stronger ends, the maximum drops to the weaker and current is capped.
- **Authored to add up.** A Modifier Grant's optional `stacking: 'ADDITIVE'` ("Stacking: Additive" in
  the node map, shown for `BONUS`, `PENALTY`, `MULTIPLY` and `ADD_BONUS_DIE` and cleared elsewhere) makes every use count. It is
  never filled by default; absent means the rule above.

Not covered: an end trigger on an attack roll or a hit (`ON_ATTACK_ROLL`, `ON_HIT`, `ON_ATTACKED`)
ends every copy that names it.

## Flat roll bonuses a Creature holds (current, RULES-7)

A flat bonus or penalty an active effect gives to saving throws, ability checks, attack rolls or
damage reaches a Creature's rolls through the fold a Character's take. There is one source builder
and one set of readers:

- `buildActiveEffectGrantFoldSources` (`character/characterGrantFoldSourceFacts`) turns held effects
  into fold sources for both: counting copies only, bound to the grant's item, and without rolled
  dice (`ADD_BONUS_DIE`) or hit point maximums, which their own readers apply.
- `foldDnd5eCreatureGrants` folds them with the Creature's own Feature grants.
  `resolveDnd5eCreatureActiveBonuses` (`systems/dnd5e/creatureFeatureGrantFold`) folds the held
  effects alone, since a stat block already prints the Creature's own bonuses, and reads the result
  with the Character's readers: `modifierBonuses` and `abilityCheckBonuses`
  (`character/modifierBonusGroups`), `dnd5eCharacterWideBonuses` and `dnd5eAttackBonusTotal`. Domain
  filters, restrictions, item-bound grants and source scope are the fold's, so they cannot differ.
- The Encounter reads it through `modifierScopeCapabilityRegistry.creatureActiveBonuses`, which the
  Encounter tier supplies (`systems/dnd5e/modifierScopeAdapter`, ADR 0042): saves in
  `withCreatureActiveGrantSaves`, every ability check in `actorContestFacts`, attack and damage in
  `withCreatureActiveGrantAttackBonuses` at preparation, on top of the mechanic discovery printed.

Armor class, speed, skill totals and hit point maximums keep their own readers
(`activeFixedGrantTotal`), and rolled dice theirs; the reader above asks only for the four roll
domains, so nothing counts twice (`creatureActiveBonuses.test.ts`).

Not covered: a save bonus authored with no ability adds nothing for a Character or a Creature (saves
read per-ability groups). A Creature's fixed-amount damage takes no flat damage bonus, the same as
from a magic weapon. A Creature has no proficiency facts, so a bonus authored for unproficient
checks only applies to all of its checks, and one for proficient checks to none. A Creature's initiative, the defender's check in a
disarm, and the save rows of a Character in a Creature's form read no held flat bonus.

## Portable live preparation

`rules-runtime/character/builderPreparation` and `character/sheetPreparation` own reconciliation,
readiness and Character evaluation over authorized inputs. `character/contextPreparation`
(`prepareCharacterRuleContext`) owns source selection, retained Equipment handling, inheritance
resolution, feature collection and the Spell catalogue decision, over injected typed readers.
`prepareCharacterRuleSources` compiles sources once for repeated evaluation; `evaluateCharacterRules`
accepts it only with the same immutable context object.

**Builder catalogue.** `assembleCharacterBuilderContext` builds the catalogue in `selectors` or
`resolution` scope. Its readers return each pool's picker facts in the content snapshot index shape (ADR
0036), a subrace already joined to its base Race. `selectors` takes `CharacterBuilderCatalogueReaders`
(every picker pool) and is the browser's, via `character/snapshotReaders` (`createSnapshotReaders`,
`createLazySnapshotReaders`) over the parsed snapshot objects of one Character's manifest, where a `SOURCE`
root shadows a Campaign share of the same root. `resolution` takes only
`CharacterBuilderResolutionCatalogueReaders` (Classes, Equipment, Feats) and serves the server's Sheet,
assignment and source-loss paths through `characters/builderContext`.
`assembleCharacterReferencedBuilderContext` serves the Convex Builder commit from referenced current
publications. `character/builderPayload` (`resolveCharacterBuilderPayload`) turns a context into the
Builder payload, and `character/snapshotBuilderEvaluation` wraps that over snapshot readers.
`characters/builderSnapshotParity.test.ts` proves the snapshot payload equals a full-pool evaluation.

**Room.** The room receives stored Character, Sheet, Campaign and Run inputs through `room-inputs` on
hydration; authored content comes from the room's verified content snapshot objects through
`createSnapshotReaders` (`roomContentSnapshots`, `nativeCharacterRules`). The `liveSessionCharacterRules`
contract shapes the Character rules scope. Source access remains the Character owner's, and Convex does not
evaluate Character rules for live play. The room uses the same context, Builder catalogue and Sheet
preparation functions, without serializing database contexts or Maps.

**Encounter preparation.** `encounterMovementTargets` owns target facts, effect reductions and reaction
source compilation; `encounterMechanicsBatchPlan` owns the Character/actor transition plan;
`encounterActionSources` and `encounterActionMechanicsPreparation` own action source resolution (Creature
feature, basic action, repeat path, Character action, and an optional combat rule's own action, `RULE`:
see [D&D optional combat](dnd5e-optional-combat.md)) and target, resource, relationship and execution-plan preparation; `encounterActionEffects` and
`encounterActionEconomy` own effect planning and allowance calculation (no reads for Manual mode or
actions without an allowance); `encounterCreatureEquipmentSources` owns Equipment snapshot pinning and
loadout binding checks. The room reads actors, effects and definitions through its read ports and commits
through its write ports (`roomEncounterReadPorts`, `roomEncounterWritePorts`). Convex adapters that
still call these modules authorize their reads first.

**Other pure helpers.** Sheet commands and projection (`sheetCommandReducer`, `sheetRest`, `sheetRoll`,
`sheetPanel`, `sheetProjection`), spell eligibility, `campaignClock` boundaries and the shared
1,000-character resource pool key bound live under `character/` and the package root. Authentication,
randomness, history and atomic consumption stay with the caller. See [character](character.md) for Sheet
and Builder ownership.

## D&D 2014 adapter

D&D 2014 supplies policy for abilities, skills, attacks, saves, damage, conditions, spellcasting,
Concentration, reactions, initiative, legendary and recharge behavior, and approved optional combat
settings, all outside the Kernel. The checked-in SRD must compile through the same contracts as homebrew,
and every mechanics-bearing path is classified Automatic, Assisted or explicit Manual/Judgment.

`platformRulesRuntime` supplies the installed capabilities and operations to execution and publication.
The focused `platformEncounterPolicy` and `platformCharacterPolicy` bindings use the same D&D policies and
System UUID without initializing the rest. `evaluateInstalledEncounterActors` and
`evaluateInstalledCharacterPolicy` select the System by UUID, validate schema facts and results, and
reject unknown Systems. Whole-policy composition resolves spell access before the grant fold, then
modifiers and derived stats, defenses, movement and senses, vitals, spell mechanics, slots and resources,
actions, eligibility and rest. Policy modules are looked up through `platformPolicyModules`; unsupported
policy keys and contract versions are rejected.

**Modifiers and combat math.** `systems/dnd5e/modifierApplicability` is the one scope rule: a `GLOBAL`
modifier applies Character-wide, a `SOURCE` modifier only while its own source is evaluated, narrowed by
Equipment and Spell facets. Restrictions the fold cannot evaluate fail closed. A Subclass context's
`SUBCLASS_SPECIALIZATION` condition is decided from the class entry's stored `specializationId` (a Draconic
Bloodline's dragon, SPELLS-31.T5k; `subclassSpecializationGrantFold.test.ts`); a Subclass context without one
fails closed. `systems/dnd5e/attackKind`
classifies `MELEE | RANGED | UNARMED | MELEE_SPELL | RANGED_SPELL`; `dnd5eAttackRollContributors` adds an
action's own contributors to the Character-wide `rollContributorEvidence`. Armor class uses one
calculation (best of worn armor, unarmored, or an authored formula; a shield and flat bonuses add).
Modifier kinds without a consumer are rejected at grant validation (see [authoring schema](authoring-schema.md)).

**Creature loadout replacement and the printed attack.** A Creature Feature action binds to its loadout Equipment by attack kind (`triggerCode`) alone: the Feature's own print governs the bound attack's damage and damage type, so a Creature printed with a different damage type than its Equipment's default (the Ogre Zombie's bludgeoning Morningstar) still runs. `replaceActorEquipment` keeps that binding honest: the replacement must keep the attack kind the Feature acts through and, for an entry a Feature action is bound to, the damage types of the Equipment it replaces (`equipmentReplacementKeepsDamageTypes`), so a piercing weapon swaps for another piercing one and a bludgeoning weapon is refused.

**The GM's loadout command (AUTHORING-17).** `REPLACE_CREATURE_EQUIPMENT` changes one instance's loadout in
one step: `changed` gives existing entries an item and a place, `added` gives new items a place, and
`droppedLoadoutEntryIds` removes entries. The room applies all of it, then checks the resulting loadout as a
whole (`creatureLoadoutRefusal`), so moving a shield away and taking a two-handed weapon is one legal command.
An entry that keeps its item keeps its pin; a new or replaced item is pinned at its current published version.
The room gives an added entry its id, quantity 1 and no attunement. An entry a Feature action is bound to can
be carried but not dropped, and a stack can only be carried. These refusals are domain rejections, so the GM
reads their words; every other failure stays redacted. The GM's actor projection lists the loadout
(`equipment`, from the actor's source facts) beside `statBlock.armorClass`; the player projection carries
neither. The turn-order drawer edits that list and never checks hands or computes an armor class itself.

**Creature equipment hands (D107).** A Creature's authored `equipmentLoadout` places each item in
`MAIN_HAND`, `OFF_HAND`, `CARRIED` or `WORN` (`EQUIPMENT_SLOT_CODES`, `packages/shared` core). One
function, `resolveHandOccupancy`, decides hand legality for the schema (two items in one hand), the
shared compiler, Creature publication (`apps/apis/convex/content/creatureLoadoutHands.ts`), Encounter
admission (`pinCreatureEquipmentSources`) and the GM's per-instance `replaceActorEquipment`, which
also read the Equipment's `TWO_HANDED` property because a two-handed main-hand item blocks the off
hand and a two-handed item cannot sit in the off hand. Disarm moves an item from either hand to
`CARRIED` and records the hand in the transition's `fromState`. ATTACK-18 and ATTACK-19 reuse the
function for Characters.

**Creature Equipment pins (D163).** Each Encounter Creature's `equipmentSources[]` pin holds a copy of the
Equipment version's stored `subject-compiler-v2` compilation (resolved, variant parents applied). The room,
blueprint snapshots and `creatureLoadoutHands` hydrate it with `hydrateStoredCompilation` and never compile;
`encounters/equipmentPinMigration` (steps of `content/compilationMigration:run`) re-pins older rows.

**Default attack (ATTACK-19, D107).** `encounterDefaultAttackActionId` (`encounterDefaultAttack.ts`)
picks the action the tabletop drawer starts on, reported as `defaultActionId` in the action choices
(`readEncounterActionChoices`): the open Attack action's last weapon while it still has an attack
left, otherwise the available `ACTION` weapon attack bound to the main-hand item, otherwise the
available `BONUS_ACTION` weapon attack bound to the off-hand item. Hands come from
`encounterActorHeldItems` (a Character's equipped items, a Creature's loadout) through
`resolveHandOccupancy`; an action is bound by its Character item instance or Creature loadout entry.
The off-hand damage and its Two-Weapon Fighting restore stay the `withOffHandDamage` clamp above; the
drawer only reads the default and never derives it.

**Character equipment hands (SHEET-8, D107).** `state.equipment.equipped` is
`{ itemId, slot: MAIN_HAND | OFF_HAND | WORN }[]`; an unequipped item is carried. `nextEquipSlot`,
`swapHeldItems` and `promotesOffHandItem` (`packages/shared` core, beside `resolveHandOccupancy`) are the
only assignment rules: the Sheet reducer (`EQUIP_ITEM`, `SWAP_HELD_ITEMS`, `UNEQUIP_ITEM`) and the web
optimistic projection both call them. Held categories are WEAPON and SHIELD; the rest is worn. Only the
Sheet unequip promotes an off-hand weapon into an emptied main hand; `unequipCharacterItem`, shield stow and
Disarm only empty the slot, and the stow undo finds the exact entry by the recorded equipment checksum. In
the rule snapshot `EquippedState` is `{ slot }`. Armor class counts armor only when `WORN` and a shield
only in a hand; with two held shields the one with the best total (base plus its own applied modifiers)
counts, the main hand winning a tie. `encounterWieldConflict` picks the same shield.

**Drawn weapons (user ruling, 2026-09-24).** A used Character action on a carried weapon treats it as
drawn unless its equipment facts say `requiresEquipped`; the grant fold applies the same rule to
Source-scoped `ATTACK_ROLL` and `DAMAGE` grants. Armor and shield still use real equipped state.
`encounterWieldConflict` returns `STOW_SHIELD` when a `TWO_HANDED` action meets an equipped shield, via
`resolveDnd5eShieldArmorClass`. A `RESOLVE_ACTION` is `PROMPTED`: the submitter must send
`acceptedWieldConflict` naming exactly the evaluated shield; the stow joins the source Character's batch
(`stowEquippedItemInstanceId`) and the receipt records `sourceItemUseStateTransition`. Initiative
declarations, movement reactions, Legendary Actions, Cleaving and Disarm are `UNPROMPTED`. Player-driven
action submission is current: a player controller submits `RESOLVE_ACTION` for its own actor from the tabletop
action drawer (`CampaignTabletopActionDrawer.tsx` sends `acceptedWieldConflict`), so the prompt reaches the player.

**Weapon draw (ATTACK-19.T2, D107).** A directly resolved attack (`PROMPTED`) whose bound weapon is
carried draws it into a free hand for no action; declared, reactive and follow-up attacks never do.
`evaluateEncounterWeaponDraw` (`encounterWeaponDraw`) decides from `planHandDraw` (`packages/shared`
core): `DRAW` into the hand `nextEquipSlot` picks, `RELEASE_REQUIRED` when only held creatures
(`SOURCE_OCCUPIES_HAND` holds, `handHolds` on the `PROMPTED` acceptance) keep both hands from the weapon,
and `NONE` for a natural attack, a weapon already in hand, or hands full of items (swapping stays free).
A Character's attack is bound by its action equipment; a Creature's only through a loadout binding, so
natural attacks draw nothing. The draw composes with the shield stow in one Character stream version
(stow first, then draw, each with its own equipment checksum) and travels as `drawHeldItem` on the
source's equipment mutation, `sourceItemDraw` on the batch output and receipt
(`CHARACTER_ITEM_DRAW` / `ENCOUNTER_ACTOR_ITEM_DRAW`, the Creature draw being the loadout `CARRIED`
-> hand `useState` change). Undo reverses the draw before the stow and refuses when the hand moved on.
With no free hand because of holds, `RELEASE_REQUIRED` raises `HandReleaseRequiredError`. The
action-choices read marks the action `handRelease: { holds }` (the releasable hand holds) so the attack
flow asks "release which?", sends the existing `RELEASE_RELATIONSHIP`, then the attack; a released hold
is not restored by undo. The read cannot see target-dependent refusals, so it offers the release
whenever the listed action would need one; the planner refusal stays as the backstop.

**Thrown weapon (ATTACK-19.T3, D107).** A ranged attack through a `THROWN` weapon that is in a hand
leaves that hand: `evaluateEncounterWeaponDraw` returns `THROW { itemId, slot }` (the weapon's
`thrown` flag is `attackKind === 'RANGED'` and the `THROWN` property, read from the authored data, never
a named weapon). A carried thrown weapon is `NONE` (no hand is needed, so never `RELEASE_REQUIRED`), and
a melee attack with the same weapon moves nothing. The throw reuses the draw seam end to end:
`throwHeldItem` on the source's equipment mutation and the same `sourceItemDraw` receipt transition
with `movement: 'THROW'` (default `'DRAW'`). A Character's throw unequips the item (after any shield
stow); a Creature's moves the loadout entry hand -> `CARRIED`. Undo re-equips it to the hand it left,
refusing when the equipment moved on. Disarm already empties the disarmed item's hand
(`itemReleaseTransition`), and swapping weapons stays free (`encounterWieldConflict`).

**Action phases.** An authored action compiles to an immutable template; after the owner locks and
authorizes facts, at most two ordered phases specialize from it: `TEST` (one d20 stage selecting the hit,
miss, critical or save path) and `OUTCOME` (exact authored dice and scaling). Each phase is acyclic with
one evidence stage; resource use, mutations and receipts wait for the terminal phase.
`diceGraphDefinition` is the only place that doubles critical dice.

**On-hit riders (D119).** A passive Feature's trigger-matched direct `ON_HIT` outcomes (damage, and since
ATTACK-7.T5 any other outcome, such as a forced movement) merge into the
weapon action's compiled effect when `buildCharacterActionRuleFacts` builds the action
(`character/characterOnHitRiders`), so the rider is one more part of the same hit: resistance and critical
doubling apply unchanged. A rider with `usesTriggeringWeaponDamageType` takes the damage type of the attack's
first `ON_HIT` damage; an unmerged one fails closed. A rider whose dice grow with class level lists `CLASS_LEVEL`
rows with a `classId`; `bindFacts` supplies the actor's class levels (`dnd5e.class-levels`) and
`exactDiceConfiguration` picks the highest row at or below that level. It is the shared row selector that
other level-keyed dice (T12) reuse. A Character's riders are collected from class, subclass, race and feat
Features only. A Creature's attack takes the riders of its own passive Features through the same collect, merge
and `reduceEffectRestrictions` path in `encounterFeatureActionCapabilityDiscovery` (SPELLS-33.T3a5), with no
Equipment facts, so a rider's weapon checks never hold.
A path restriction's `DAMAGE_TYPE` check on the `EQUIPMENT` subject ("an attack that deals bludgeoning
damage") is settled with the weapon checks in `reduceEffectRestrictions`, against the types of the hit's
`ON_HIT` damage that no restriction, use limit or player choice withholds.
`ADD_BONUS_DIE` stays non-executable.

**Optional on-hit riders (D123, current).** A rider authored with `optionalOnHit: { kind: 'SPELL_SLOT' }` on a
passive weapon-attack invocation is merged into the weapon's compiled effect like any rider but stamped
`optionalRider`, and the OUTCOME specialization keeps it only when its effect id is in the bound fact
`dnd5e.selected-optional-riders`; its level-keyed rows read the paid slot from `dnd5e.spell-cast-level`
(`selectScalingRow` clamps above the authored rows, which is how Divine Smite caps at 5d8). After a hit, and after
any `CAST_REACTION` pause has resolved, the attacker's riders it can still pay for hold the occurrence with a sealed
`ON_HIT` pause (`ON_HIT_CHOICE` summary, the attacker's controller answers per D19). Option 0 is a decline; each other option pins
a rider and the way it is paid: a slot level (`SPELL_SLOT`) or a resource pool and its cost (`RESOURCE_POOL`, authored as
`optionalOnHit: { kind: 'RESOURCE_POOL', chargeId, cost }`, offered only while exactly one resolved pool carries
`chargeId` and holds `cost`). Each option also carries `riderLabel`, the name of the Feature, option or feat that grants the rider, which
`collectOnHitRiders` takes from its owner when the rider is collected (nothing is authored for it), so the decision drawer can tell two on-hit
options apart and title them by name and cost. The use option id hashes the hit, the way of paying and that label, so a changed pool, cost or
label is stale. A rider that calls a follow-up save (Stunning Strike) joins the hit's result block like a Feature-scoped rider, and when
the attack's own hit calls a follow-up save (the Assassin's poisoned Shortsword with Sneak Attack, RULES-7) every rider joins that block
ahead of the save, which stays the hit's last outcome, so the riders' damage is dealt and doubled on a critical hit before the save is rolled; a derived-DC
save is supported there, with the DC a FACT bound from the holder. Answering rebuilds the OUTCOME under the chosen binding (`onHitOutcomeBinding`); the slot
spend (or, for a pool, the `resourceConsumption` that `spendCharacterResource` also builds for an action's own
`resourceUse`) rides in the attack's own character-mechanics batch with a spell-less receipt (`spellId` and `candidateId`
are null together), so GM undo restores it. Nothing names a feature: the SRD Divine Smite and Improved Divine
Smite (`source-data/srd/classes/paladin`) are authored from core options only. Improved Divine Smite has no
`optionalOnHit`, so it is a mandatory rider.

**Cast modifiers (SPELLS-31.T5g, current).** A passive invocation authored with `castModifier: { chargeId, cost }` is a cost the
holder may pay on casting a spell. `buildCharacterActionRuleFacts` collects one `CastModifierSource` per such Effect of the
Character's features, chosen options and feats (`collectCastModifiers`); `CharacterRuleEvaluationResult.castModifiers` carries them
server-side, never as policy facts. `buildCharacterSpellCastActions` offers each on a spell cast candidate's `castModifiers`
(`modifierId`, `label`, `chargeId`, `cost`, `poolId`) only while `affordablePoolFor` finds exactly one resolved pool of the charge that
holds the cost, and never on a cast a pool already pays for. `RESOLVE_ACTION.castModifierId` names one; `prepareEncounterActionMechanics`
refuses an id the candidate did not offer, and `prepareNativeCharacterActionState` spends it through `spendCharacterResource` into the
cast's `resourceConsumption`, so it persists and reverts with the cast (and honours Manual play and the Assisted "Do it anyway"
shortfall like any pool spend). The client reads the offers as `castModifiers` on the action choice. The modifier changes nothing
else about the cast: what it does beyond the spend (Subtle Spell's missing components) stays a GM ruling on the Effect.

**Cast modifier targets (SPELLS-31.T5g2, current).** A `castModifier` may also author `targets: { outcome, base, abilityDefinitionId?, minimum? }`:
`SAVE_AUTO_SUCCESS` (Careful Spell: the named creature's save succeeds unrolled, so the success path, half damage included, still applies)
or `SAVE_DISADVANTAGE` (Heightened Spell: disadvantage on the named creature's first save against the cast). The candidate's
`castModifiers[].targets` is `{ outcome, max }`, where `max = max(minimum, base + the holder's modifier in abilityDefinitionId)`
(`castModifierCountCap`; `minimum` defaults to 1 when an ability is added). `RESOLVE_ACTION.castModifierActorIds` names the creatures;
`prepareEncounterActionMechanics` refuses more than `max` (or any without a `targets` modifier) and, for each target named, adds a rules-owned
`CAST_MODIFIER` disadvantage contributor to the save of the effect's ability, or lists that ability in
`conditionOutcomeRules.saveAutoSucceeds` (the existing `SAVE_AUTO_SUCCESS` test-outcome rule). A condition that fails the save unrolled
wins over a paid success. The command is sealed in the area pending context, so each creature's outcome is fixed at cast. Gap: the roll
card does not annotate an auto-succeeded save.

**Cast modifier further targets (SPELLS-31.T5g3, current).** `targets.outcome: 'EXTRA_TARGET'` (Twinned Spell) adds `base` creatures to a
spell that aims at one creature: `aimsAtOneCreature` (no shape, range not Self, targeting absent or SINGLE_TARGET) gates the offer in
`buildCharacterSpellCastActions`, so a list, area or Self spell never offers it. A modifier's `perSpellLevel` multiplies its `cost` by the cast
level (`castModifierCostAtLevel`, minimum 1 for a cantrip). The seam is `prepareEncounterActionSource`: given the chosen `castModifierId` it
derives a `targetPolicy` whose targeting is `CHOSEN_CREATURES` with `maxTargets = 1 + max`, so the cast runs through the existing `ACTORS`
path (`planNativeLiveEncounterActorsAction`) with each creature still held to the spell's single-target requirements (`creatureTargeting`).
The client sends the primary and further creatures as `target.kind: 'ACTORS'` without `castModifierActorIds`; the room refuses fewer creatures
than paid for. Twinned Spell is authored from core options only (`gmRulingEffect` + `castModifier`), and the `CLASS_SORCERER_METAMAGIC_TWINNED`
closed kind is deleted.

**Cast modifier parameters (SPELLS-31.T5h, current).** A `castModifier` may author `parameters`, a discriminated union on `parameter` (schema `castModifierParameterDtoSchema`) that changes the cast itself. Only `RANGE` ships: `{ multiplier >= 2, touchDistance }`. `castModifierRange` (rules-runtime `characterCastModifiers.ts`) is the one rule: a DISTANCE range multiplies `amount` and `longAmount`, TOUCH becomes a DISTANCE of `touchDistance`, and any other kind (SELF, SIGHT, SPECIAL, UNLIMITED) returns null. The offer filters on it (a spell it cannot change is not offered the modifier) and echoes the parameters on `castModifiers[]`. `prepareEncounterActionSource` resolves `castModifierId` for both the single-target and the area paths: an id not in the candidate's offers, or one whose range returns null, throws `EncounterValidationError`, and otherwise the returned `targetPolicy.range` is the replaced range. Distant Spell is authored this way. **Duration (SPELLS-31.T5h-2, current).** `DURATION` is `{ multiplier >= 2, minimumMinutes, maximumHours }`. `castModifierDuration` (same file) is the one rule: a timed duration of at least `minimumMinutes` becomes `min(turns * multiplier, maximumHours)` (a minute is 10 turns, `ROUNDS_PER_CAMPAIGN_MINUTE`) and never shrinks; an untimed or shorter one is unchanged. `castModifierExtendsDuration` makes the offer filter withhold the modifier from a spell whose every timed effect it leaves as it was (an instantaneous spell, a short one, one already at the cap). `prepareEncounterActionMechanics` returns the resolved `castModifier`, and both `prepareNativeSourceEffect` (a summon carrier or a zone placer grant) and `prepareNativeActionEffectsPlan` pass its `parameters` as `castModifierParameters` to the effect plan, which applies `castModifierDuration` to `baseRemaining` before the end-of-turn `+1` that counts the current turn. Extended Spell is authored this way; its closed rule kind is deleted. Concentration does not exclude a spell: Hold Person is offered the modifier, an untimed spell is not.

**Quickened Spell and the spell-casting limit (SPELLS-31.T5h-3, current).** The second parameter is `ACTIVATION`: `{ activation: 'BONUS_ACTION' }`. `castModifierActivation` (same file) is its one rule: a cast of exactly one Action becomes that activation; any other activation, and a spell whose casting time is minutes or hours (it compiles to the action that begins it, [ADR 0044](../adr/0044-spell-casting-time-stated-once.md)), returns null, so the offer filter drops the modifier and a forged pick throws `EncounterValidationError`. `prepareEncounterActionSource` returns the source with `candidate.mechanicFacts.invocation.activation` replaced, so the action-economy step spends the Bonus Action allowance without knowing about Metamagic. Quickened Spell (2 sorcery points) is authored this way and `CLASS_SORCERER_METAMAGIC_QUICKENED` is deleted. The System owns a limit on spells cast in one turn: `ActionEconomyCapabilityAdapter.spellCastingLimit` (D&D: `actionEconomyPolicy.ts`) refuses a bonus action spell after any spell cast with an action other than a cantrip, or after another bonus action spell, and refuses a non-cantrip action spell after a bonus action spell; reaction spells and casting times in minutes or hours are outside it. A cast candidate carries `spellLevel` so a cantrip can be recognised, and `castingTimeUnit` so both rules can tell a long casting time from a casting time of one action (`isLongCastingTime`). The limit reads the actor's turn-scoped `resources.spellCasting` (`{ turnSequence, bonusActionSpell, actionSpell }`, schema `encounterSpellCastingStateDtoSchema`), which mirrors `resources.attackAction`: a record whose `turnSequence` is not the run's current one counts as empty, so no turn-start reset exists. `evaluateNativeLiveActionEconomy` evaluates it for every Character spell cast under a non-Manual mode and a barred cast comes back with the economy marked unavailable and a `limit` message, which `encounterActionEconomyWarnings` turns into the overridable `ACTION_ECONOMY_UNAVAILABLE` warning (an Assisted override casts anyway and still records the cast, so the next cast is judged against it); an allowed cast attaches a `spellCasting` `{ before, after }` transition to the allowance consumption. It is applied in `consumeEncounterActionEconomy`, stored on the receipt's `actionEconomyTransition.spellCasting`, and restored on GM undo (`revertEncounterSpellCastingTransition`, which refuses once a later spell changed the record). The refusal is a server rule, not a choice-listing warning, and the stored shape is new with no migration (D196).

**Sparing creatures (SPELLS-16, current).** A passive Effect's authorable `sparesCreatures` (`base`, `plusSpellLevel`, `magicSchoolIds`; the
Evocation wizard's Sculpt Spells is `1 + spell level` for evocation spells) gives a cast candidate `sparesCreatures: { max }`, summed
across the Character's sources by `sparedCreatureCap`, and the action choice carries it to the client. The area command names the
creatures on the POINT, CASTER_CENTERED or DIRECTED target's `unaffectedActorIds`; `prepareNativeAreaAction` refuses more than the cap
or an unknown actor, and the executor catches those creatures but seals no save for them, so they take no damage. A zone keeps its own
rule (`choosesUnaffected`, no cap). Whether the spared creatures are ones the caster can see stays a GM ruling on the Effect.

**Path restrictions (D119).** An Effect path may carry `restrictions`, a facet (OR-ed groups of AND-ed
conditions) that gates whether its result is owed. The compiler copies it onto each entry. Two stages settle it:
`buildCharacterActionRuleFacts` resolves the weapon checks (`EQUIPMENT` contexts: `EQUIPMENT_PROPERTY`, item
identity, through the same `dnd5eActionRequirementsMet` the Rage restrictions use) against the attacking item and
leaves only circumstance checks, `ATTACK_ROLL_MODE`, `ENEMY_NEAR_TARGET`, `MOVED_TOWARD_TARGET`, `BOUND_BY_EFFECT` and (against a `CREATURE` context) `CREATURE_TYPE`, `CREATURE_SIZE` and `TARGET_BELOW_MAXIMUM_HIT_POINTS` (`reduceEffectRestrictions`, `systems/dnd5e/attackRestrictions`); an entry
that can never be owed is dropped, one whose group has nothing left to decide is unrestricted. The attack's roll
mode is known only after the d20, so `specializeDnd5eEffectActionOutcomeBody` filters the remaining
restricted groups then (`attackRestrictionsMet`). It reads the mode the TEST d20 was settled in (D124): the
evidence `rollMode`, which `resolveEncounterActionPhaseExecution` passes to the adapter as `testRollMode`, not
the mode the rules derived from roll contributors. A hand-rolled advantage unlocks the rider, a flattened
derived advantage forgoes it, and a sight-governed d20 (D100) settles in the true mode, so the check follows that.
A `CREATURE_TYPE` check reads the target's creature type from `dnd5e.target-creature-type`, which the attack
TEST binds from the target's derived facts (a `CREATURE` context is `authoringModeKind: ALL` or `SELECTED` over
`creatureTypeIds`). A `CREATURE_SIZE` check (RULES-7) reads the target's System size code from `dnd5e.target-size`
the same way, over the selected `sizes`, included or excluded. The size is `targetDerivedFacts.size`, which
`buildMovementTarget` sets through `encounterActorEffectiveSize` (a Creature's snapshot size, a Character's
effective size from its facts); a target with no size matches no selected size. A `TARGET_BELOW_MAXIMUM_HIT_POINTS` check (also a `CREATURE` context) reads
`dnd5e.target-below-maximum-hit-points`, which the attack TEST binds when the target's current hit points are
below its maximum (Colossus Slayer). The sealed OUTCOME template checksum hashes the authored groups, restricted or not,
so it is the same whichever the roll owes; the published graph is what differs. Only `EQUIPMENT`- and `CREATURE`-context
checks are evaluated; any other subject fails its group. A path whose every group is restricted away
produces no OUTCOME graph, which the phase resolver rejects for a template that exists (see Deferred
edge cases in `docs/roadmap/future-enhancements.md`).

**Restrictions on a saving throw's result paths (current, RULES-7).** An `ON_SAVE_FAIL` or `ON_SAVE_SUCCESS` path may
carry `restrictions` that check only the creature making the save: a `CREATURE` context with `CREATURE_TYPE`,
`CREATURE_SIZE` or `TARGET_BELOW_MAXIMUM_HIT_POINTS` (`checkPathRestrictions` in `packages/schema/src/effects/effect.ts`
refuses any other subject or check there, since a save has no roll mode, weapon or approach to read). "An undead that
fails is also frightened" is a second failed-save path with the restriction, beside the unrestricted one. The save TEST
binds the same target facts as an attack TEST (`dnd5eTestTargetFacts`), once for each creature that saves, and the one
evaluator decides (`entryOwed`, `attackRestrictionsMet`): a path the creature does not meet applies nothing to it, and a
save whose every result is withheld settles with no application. A zone's saves are frozen at placement, before the
creatures that make them are known, so `zoneComponentPlan` refuses a restricted save result ("A zone’s saving throw
cannot limit a result to some targets.").

**Enemy near the target (D119 e).** `ENEMY_NEAR_TARGET {feet}` is the second circumstance check: another
creature hostile to the target, able to act (not defeated, not incapacitated), within `feet` of the target,
measured by `measureSceneTokenFootprintDistance` between the target's token and the candidate's and converted
to feet (`encounterEnemyProximity`, `nearestAbleEnemyProximity`). The attacker and the target never count;
a NEUTRAL actor is never hostile. `prepareEncounterActionMechanics` asks its optional `loadEnemyProximity`
supplier only for an attack whose compiled Effect reads the predicate (`effectReadsEnemyProximity`), and puts
the answer in the binding's `sourceDerivedFacts.attackEnemyProximity`; `bindFacts` emits it as the TEXT fact
`dnd5e.attack-enemy-proximity` (`{"nearestFeet": number | null}`). An attack without the fact (no Scene
context, or a path that supplies no loader) leaves the check unanswerable, so
the group fails whether the constraint is INCLUDE or EXCLUDE. The Session Worker's supplier
(`nativeAttackEnemyProximity`) re-reads the locked Scene through `ACTION_AREA_SCENE` and loads every actor it
consults through `loadTarget`, so the room's existing fences are what refuse a mismatch: the capture refuses a
moved Scene version (`Action Scene context is stale.`) while planning, the commit's read fence covers the
consulted actors' revisions and the Encounter version, and the currentness and bound-facts checksums over the
binding refuse a resumed paused attack whose fact changed. The capture reads every bound actor's token, so an
unavailable token refuses the attack, as for an area action. Persistence never
re-runs rules (ADR 0035); this is the room-authoritative reading of "persistence re-verifies". A movement
opportunity attack supplies the same fact: the Session Worker places the mover at the contact point of its
planned path and measures the Scene with the same helper (`measureNativeEnemyProximity`).

**Moved toward the target (D164).** `MOVED_TOWARD_TARGET {minFeet}` is the third circumstance check, the
printed Charge gate ("moves at least N feet straight toward a target and then hits it on the same turn"). It
passes when the attacker's latest voluntary move this turn closed at least `minFeet` between its start and
end positions and the target's token (`movedTowardTarget`, `encounterMoveToward`): distance(start, target) -
distance(end, target). No heading or path is stored. The D38 `encounterTurnMovements` row keeps that move as
`lastMove` `{start, end}` beside `usedFeet`; each voluntary move replaces it, and forced movement or a teleport
clears it (`recordTurnLastMove`, `clearTurnLastMove`). A `lastMove.end` that is not the attacker's current token
position (undo, a drag) answers 0 closed feet. `loadMoveToward` (supplied only for an Effect that reads the
predicate, `effectReadsMoveToward`) binds the TEXT fact `dnd5e.attack-move-toward` (`{"closedFeet": number}`);
without it (no Scene, or a reaction or opportunity attack, which have no turn record) the group fails whichever
the constraint. The Session Worker reads the record through the `TURN_LAST_MOVE` capture. A move published in
segments records only its last segment.

**Bound by an Effect (SPELLS-31.T4v).** `BOUND_BY_EFFECT {effectIds}` in an `EQUIPMENT` context is the fourth
circumstance check, the printed "your pact weapon" gate (Lifedrinker). It passes when one of the attacker's active
Effects named in `effectIds` binds the attacking item: an active grant whose `bindsChosenItem` grant is bound to
that item instance (`itemBindingEffectIds`, `encounterActiveGrants`). `prepareEncounterActionMechanics` computes the
list for a `CHARACTER_ACTION` attack made with equipment and puts it in `sourceDerivedFacts.attackItemBindingEffectIds`;
`bindFacts` emits it as the TEXT fact `dnd5e.attack-item-bindings` (a JSON list of authored Effect ids). Without
the fact the list is empty, so an INCLUDE check fails and an EXCLUDE check passes. The binding itself is authored:
Pact of the Blade is an ACTION Effect on a chosen held melee weapon that first ends its own earlier binding
(`END_EFFECTS SAME_EFFECT`), then binds the weapon with a `WEAPON_PROFICIENCY` `ENABLE` grant and the `MAGICAL`
attack trait, until dispelled or the weapon is released (`ON_CHOSEN_ITEM_RELEASED`). A `WEAPON_PROFICIENCY`
grant makes the holder proficient with attacks its modifier applies to (`resolveAttackBonus` in
`systems/dnd5e/characterActionMechanics`, `max(listed, granted)`, so expertise is kept). Only the room folds active
grants into the Character policy (`withCharacterActiveGrants`); the Sheet shows the unbound bonus.

A Charge is a passive attack rider that names the Feature whose attack it rides (`ridesFeatureId`, T5n2), so it
never rides the creature's other attacks of the same trigger. `mergeOnHitRiders(effect, riders, attackFeatureId)`
moves a scoped rider's entries, and the weapon's own, into the weapon's result block as SEQUENTIAL, so the
rider's damage and follow-up save compile into the hit's immediate save band. That band deals each damage
entry, and calls the save, only when its path is owed: without the closing move the attack is the plain weapon
hit. The SRD Giant Elk, Minotaur Skeleton, Unicorn and Wereboar author it through `chargeEffect`.

**Once per turn (D119 f).** `usage: ONCE_PER_TURN` on a path limits it to one hit per turn of any creature
(Sneak Attack can land on a reaction). The usage key is the compiled effect id for a path in the attack's own
Effect and the Feature id for a passive Feature rider merged onto the attack (`oncePerTurnUsageKey`; a
compiled Effect has one entry per scaling row, so keys are deduplicated). The record is the D38 row
`encounterTurnMovements`, keyed (Encounter, round, turn actor, actor), extended with `usedOncePerTurn`
(sorted key ids); there is no second table. `loadTurnUses` (`encounterActionMechanicsPreparation`) reads it
only for an attack whose Effect reads it (`effectReadsTurnUses`), and `bindFacts` emits it as the
`dnd5e.attack-turn-uses` TEXT fact; `pathOwed` refuses a limited entry whose key is spent. After the roll
`spentTurnUses` derives the spent keys from the final evidence `sourceEntryBindings`. The commit writes
them in the same transaction (`spendTurnUses`; spending an already spent key throws), the command record keeps
`turnUses {round, turnActorId, keys}`, a replayed command returns the stored result before any spend (so it
never spends twice), and `REVERT_LAST_ACTION` gives them back (`restoreTurnUses`). A movement opportunity attack carries `turnUses` on
its reaction settlement and spends them for the reactor. ATTACK-9.T6 reads the same row. Character on-hit
riders merge only onto equipment-sourced attacks (`collectOnHitRiders`), so a Feature-sourced attack, such as
a creature-style Bite Feature, gets no rider.

The immediate follow-up save shapes the
adapter supports, ranged long range (`longAmount`) and an attack's close range, inside which it has
disadvantage (`closeAmount`, a Lance's 5 ft, D217; both through `encounterActionRangeContributor`), reach 0 swarm
attacks, timed conditions (one effect owning several conditions and, beside them, a speed grant:
`conditionContributions` and the plan-level `lifecycle`, SPELLS-27.T9) and multi-condition hits are defined by the compiler
(`systems/dnd5e/effectActionCompiler`) and fail closed outside those shapes. Range and reach use one
measure, `measureSceneTokenFootprintDistance`. The primary entries before an immediate save are the hit's
damage and any GM rulings beside it (Wereboar Tusks' curse ahead of its Charge save, ATTACK-5.T4w); a
ruling rolls no dice and sizes no hit point maximum reduction. The SRD attack sweep
(`__tests__/srdCreatureAttackSweep.test.ts`) prepares, executes and plans every SRD Creature attack with no
exceptions (ATTACK-5.T4w retired its allowlist). Versatile grips author one effect per grip.

Positional attack contributors (current, ATTACK-12.T2f): `encounterActionPositionalContributors`
(`encounterPositionalContributors.ts`) is the single home for roll-mode contributors that come from where
creatures stand. It returns the Facing arc contributors and the System's Flanking contributor, which it
reaches through `optionalCombatPolicyCapabilityRegistry` (`resolveFlanking`). Flanking facts come from
`loadEncounterFlankingFacts`: allies of the attacker in contact with the target, whether each holds the
policy's participant capability (`flankingParticipantCapabilityDefinitionId`), and whether each sees the
target. Each preparation site supplies its own tokens and perception through `loadFlanking`: the room's
attack and root-action plans (`nativeLiveAttackSceneLoaders`), the movement opportunity attack measured
at its contact point, and the Convex action preparation. `encounterActionTargetPolicy` stays free of
registry imports, because the System adapters import it.

**Hit point maximum reduction (SPELLS-33.T3a4).** A `HIT_POINT_MAXIMUM_REDUCTION` whose `DAMAGE_TAKEN`
amount names a damage outcome of its own result path compiles on a direct test path too, not only in an
immediate follow-up save's failure: each path's OUTCOME graph gets one reduction proposal bound to that
path's damage proposal. The proposal carries the path that authorizes it (`authorizedPath`: `ON_SAVE_FAIL`
for a nested save, the selected path for a direct one), and interpretation reduces the maximum by the
damage the target took. SRD Succubus/Incubus Draining Kiss authors it on both save paths.

**Legendary and Recharge.** Legendary policy lives in `dnd5e-encounter-lifecycle` documents; usage state stays
with Feature-owned charge identities. A Feature in the `LEGENDARY_ACTION` section is a legendary action pool:
the section alone switches the window on, under the one lifecycle its System's eligibility adapter names
(`legendaryActionLifecycleDefinitionId`), and the pool refills through its charge reset, not through the
lifecycle. A recharge roll and a start-of-turn reset are charge reset kinds, not rule
records (RULES-9, D245): no Feature names a rule to get them. Recharge runs for the incoming actor in the shared
turn occurrence. `encounterRechargeLifecycle` offers a roll for each spent Feature charge of the entering
Creature whose reset is `RECHARGE_ROLL`, and runs the System's one recharge graph
(`rechargeRollCapabilityRegistry`; D&D: `createDnd5eRechargeDefinition`), which compares the d6 with the fact
the charge's `rechargeMinimumRoll` supplies. A spent use stays spent until that roll restores it (D244).
`encounterTurnStartChargeReset` stages a full restore of each spent charge whose reset is `TURN_START`, with no
roll and no pinned definition. Both act on stat-block actors in an Encounter only: on a Character Sheet, and in
a Manual Run, a use with either reset is restored by hand (the Sheet reads its recovery trigger as `MANUAL`).
At each `END_OF_OTHER_ACTOR_TURN` boundary the occurrence freezes a UUID-sorted owner queue; each eligible
owner gets at most one window, and the turn resumes after the queue is terminal
(`encounterTurnLegendaryDiscovery`, `discoverTurnLegendaryWindows`). A Feature option may run another
action Feature of the same Creature through `actionReference: { featureId, chargeCost }`. An option may
also create active effects (a `FREE` activation with a Feature charge, e.g. Unicorn Shimmering Shield, may
target any creature including its owner under D99). `execute()` prepares the effects plan before the
mechanics plan, records the created effects on the EXECUTED evidence (`createdEffects`, an opaque record
array parsed with `activeRuleEffectRecordSchema` at use) and `persistEncounterTurnResources` stores them
through `persistEncounterActionEffects` in the turn commit. Range is not enforced here: discovery has no
Scene geometry, so every actor the policy allows is offered.

**Grant lifetimes (D99).** A timed `APPLY_GRANT` of modifiers compiles to a `MODIFIER_GRANT` active
effect (`modifierGrantPlan`). Its authored `lifecycle.turnAnchor` names whose turn counts it down and at
which boundary (`TARGET`, i.e. the holder, at `END_OF_TURN` when absent); the plan carries it as its
`tickAnchor`, the stored recurrence's `anchor` and the expiration's `decrementStage`. A grant made on its
anchor actor's own turn with an `END_OF_TURN` boundary counts one more turn, so "until the end of its next
turn" outlasts the current one. The longest authorable duration is `MAX_ACTIVE_EFFECT_TURNS` (14,400 turns,
24 hours; SPELLS-4.T2a3, D156), exported from `packages/schema/src/shared/activeRuleEffectLifecycle.ts`; the compiler
leaves a longer duration MANUAL and never clamps it. The stored tick fields (`expiration.initialRemaining`,
`lifecycle.remainingTicks`, the grant listing) allow `MAX_ACTIVE_EFFECT_STORED_TICKS`, one more, for that extra
own-turn tick. Grants are stored with `recurrenceStage: 'NONE'`, so the turn-effect kernel
never selects them. A timed condition with a `SOURCE` turn anchor (Color Spray's blindness, "until the end of
the caster's next turn") is stored and counted the same way, extra turn included; the kernel counts other timed
conditions on the holder's turns.

**Own-turn counting rule (current, RULES-7).** `prepareRecurringActiveEffect` decides the first count for every
plan, whichever counter runs it (grant ticks or the turn-effect kernel). A plan counted at `END_OF_TURN` that is
made on its anchor actor's own turn (the holder, or the source for a `SOURCE` anchor) counts one more turn, so the
end of the turn it is made in takes none of its duration: a one-minute effect an actor puts on itself on its own
turn is held through its next ten turns, and "until the end of its next turn" does not end on the turn it lands
(a readied spell or a reaction that lands on the holder during the holder's own turn included). An effect made on
another actor's turn, on the holder or on anyone else, gains nothing. Two plan facts opt out, and both are set by
the compiler from the authored data, never by a named feature:

- `includesCurrentTurn`: the duration is authored for the turn (`durationKind: 'TURN'`), which already counts the
  turn in progress. The grant, condition and band-condition plans all carry it at plan level.
- `firesAtCountedTurnEnd` (the predicate beside the +1): the plan gives a result at the end of each counted turn,
  so its authored count is the number of results. That is an `END_OF_TURN` plan with a `turnEndGate` (Blink: ten
  rolls in its minute), `recurringResult` (an authored recurring heal or damage, an attached object's damage) or
  `recurrenceDeferred` (the composed heal of a held grant). A repeated end-of-turn save is a lasting plan and
  takes the +1. A plan counted at `START_OF_TURN` needs none: its first count is its anchor's next turn.

A zone's timed condition follows the same rule through the same predicate (`countsFromNextOwnTurnEnd`, current,
RULES-7): `planSpatialHeldCondition` takes the `currentActorId` of the commit that applies the condition, so a
creature that walks into the area on its own turn, or that an action catches in the area on its own turn, holds
`holderTurns + 1`. A turn-boundary commit passes null: a start-of-turn condition has that whole turn ahead of its
first count, and an end-of-turn one is planned after the turn's effects are counted. A zone condition authored for
the turn (`durationKind: 'TURN'`) compiles `heldCondition.includesCurrentTurn` and takes no extra turn. A condition
its holder repeats a save against keeps the count of that save. A placement stored before the flag existed carries
none, so it is counted as a lasting duration.

A Legendary turn window opens after the ending turn's effects and grants are counted (`persistEncounterTurnCommit`
runs the turn effects and grant ticks before `persistEncounterTurnResources`), so an option's effects are planned
with `afterTurnEnd` and never gain that turn: a minute left on the creature whose turn just ended is ten of its turns.

Compiled plans are never stored (Character entries compile on each load, Creature plans on each use), so these
optional plan facts need no compiled entry version change.

**Source-anchored recurrences (current, SPELLS-33.T6n2).** Every stored recurrence names a required `anchor`
(`HOLDER` or `SOURCE`): the actor whose turns time it. The D&D compiler maps an authored `turnAnchor.actor` to the
plan's `tickAnchor` in one place, `planTickAnchor` (`TARGET` or none to `HOLDER`, `SOURCE` to `SOURCE`), and a
`SOURCE` anchor requires an Encounter origin with a source actor. A counted `SOURCE` effect runs through grant ticks
(stored at `recurrenceStage: 'NONE'`); an uncounted one keeps its stage and runs in the turn-effect kernel on its
source's turns, the holder-turn phase following the D144 pattern. `selectTurnEffectCandidates`
(`encounterTurnEffectState`) is the one selection Convex and the room share: at a turn boundary it picks the
actor's own `HOLDER` effects and every `SOURCE` effect whose source is that actor, across holders, in creation order
(`createdOrdinal`, then id), and skips a `SOURCE` effect on its holder's own turn. An effect whose source is not in
this Run falls back to its holder (D151). The kernel then runs one mechanics batch per holder: the save goes to the
held creature's controllers, the damage dice to the source's. Shambling Mound Engulf (2d8+4 bludgeoning, DC 14
Constitution) is the SRD case; dev data was migrated by `rules/recurrenceAnchorMigration`.

**Hit-point loss recurrences (current, SPELLS-33.T6n2b).** A hold's `recurrence.outcome` is one exact dice
outcome: `DAMAGE` (one damage type, `DICE`, no scaling or bonuses) or `HIT_POINT_LOSS` (`{ id, effectKind,
diceConfig }`, no damage type). `relationshipRecurrencePlan` (`effectActionRelationshipGraphs`) returns a null
`damageTypeId` for a loss; the graph then proposes `dnd5e.hit-point-loss-proposal` (no save) or, behind a fixed-DC
save, the registry's `ENTRY_DICE_HIT_POINT_LOSS` outcome (`dnd5e.test-hit-point-loss-proposal`), which shares the
entry-dice nodes of `ENTRY_DICE_DAMAGE` but takes no save multiplier or Evasion. `interpretDirectProposal` settles it
as a `HIT_POINT_LOSS` application (the hit-point amount shape: temporary hit points absorb it first, current hit
points take the rest, capped at what the target has). It is not damage: no defense resolves it, no interception
answers it (`applyDamageInterceptions` only rebases it), and it adds no death-save failure, Concentration check or
massive-damage kill. The fold (`foldCharacterMechanicsApplications`) and both receipt validators recheck its
arithmetic. The Stirge's Blood Drain is the SRD case (converted in T6n3).
A relationship outcome is held on one bounded result path: an attack's `ON_HIT`/`ON_CRIT`, a contest's
`ON_CHECK_SUCCESS`, a direct use's `ON_USE`, or (SPELLS-33.T6n4) a save action's `ON_SAVE_FAIL`. `relationshipPlan` gates
the plan with `resultGate` on that path, so a target that makes the save is never held. The Water Elemental's Whelm is the SRD case (D202): a Self area over its own space, like the Whirlwind,
whose failed save damages and holds the target. A hold behind a nested follow-up save on an attack hit (the Purple Worm's swallow) is
still a GM ruling: the nested save's result path is not yet a gate.
`planEncounterGrantTicks` (`encounterGrantLifetimes`) raises the boundary as a `TURN_BOUNDARY` event (see "Event hooks") on every
such effect anchored to the boundary actor, which counts it down or expires it, whoever holds it, and an expired one releases the conditions it alone held, and `persistEncounterGrantTicks` writes it in the turn
commit's transaction. A grant's `CONSUME` lifecycle triggers (`ON_ATTACK_ROLL`, `ON_ABILITY_CHECK`) name the events that use it up: it is deleted by its holder's next
attack-roll action (not a save action) or ability check and stored on the command as `consumedGrants`, which GM undo
restores (`discoverEncounterEventHooks`, `consumedGrantPersistence` in encounter-persistence). Help is the
grant that carries both events. **Movement-bound end events (SPELLS-31.T5n):** `LIFECYCLE` `END` triggers also take `ON_MOVE` and `ON_TAKE_ACTION` (qualifier-free; the other trigger arms carry qualified events). `ON_TAKE_ACTION` ends with `actionEndedEffects` on any action the holder takes, read from the effects held before it, so the action that creates the effect does not end it. `ON_MOVE` ends with the holder's voluntary movement: the evaluator's terminal result carries `moveEnds`, the command settles a `MOVE_END` settlement (`persistLiveMovementMoveEnd`), forced movement and teleports do not end it. The facet predicate `TURN_MOVEMENT` (`maxFeet` or `maxSpeedFraction`) is a holder-state predicate decided from `EncounterHolderState.turnMovement`, filled by the `TURN_MOVED_FEET` capture over `encounterTurnMovements.usedFeet`. **Ability checks (SPELLS-4.T2c2, D156):** `ABILITY_CHECK` takes `ADD_BONUS_DIE` (Guidance). A check raises a `TEST` event with its ability (`{ kind: 'TEST', test: 'CHECK', ability: { code } }`), which spends only the effects whose ability-check grant applied to that ability; a bare check (`ability: null`, a contest's) spends none that hold such a die. The Sheet adds and spends a carried die in `evaluateCharacterRoll` (`carriedTestDice`). **D20 floor (SPELLS-4.T2c3, D156):** `MINIMUM_ROLL` on `ABILITY_CHECK` (a payload `amount` of 2 to 20; Glibness) floors the d20 a check counts. It is automatic: the roller replaces only a lower face, so the option needs no choice. `abilityCheckMinimumRoll` is the one floor reducer: it reads the highest floor the holder's active effects and, for a Character, its folded feature grants (Reliable Talent) give an ability (an ungated grant covers every check; the lower source id breaks a tie). A grant with `domain.proficiency` `PROFICIENT` floors only a check that adds full or doubled proficiency; half proficiency does not count. `ContestFacts.minimumRoll`, the Sheet's `carriedTestDice` and the roll records (`sourceId` names the effect or feature source) take it from there. The kernel graph still outputs the raw die: `d20CheckTotal` applies the floor to the kept face (which commutes with advantage and disadvantage) beside the modifier and added dice, so every site shares one total and `selectedNatural` stays the face kept. The floor is not spent. Reliable Talent is this option with `proficiency` `PROFICIENT` (SPELLS-31.T5c). Indomitable, Diamond Soul and Stroke of Luck spend their charge automatically and leave the reroll or changed result to a GM ruling (`MANUAL_ADJUDICATION`); Indomitable Might is description-only. **Saving throws (SPELLS-4.T2c2b, D156):** `ON_SAVING_THROW` is the same scoped test over `SAVING_THROW_MODIFIER` grants (Resistance, any ability; a death save has `ability: { code: null }` and spends an unfiltered die). `savingThrowSpentEffects` (`encounterEndedEffectRelease`) is the one spend rule: `targetEndedEffects` calls it for the saves an action settled (the d20 evidence names the save's `savingThrowAbilityDefinitionId`, set where the compiler builds the save policy), the Concentration plan and its persistence call it for the Constitution check, the turn-start death save and the Sheet's `carriedTestDice` call it with their own ability. Persistence re-derives the spent set and refuses a plan that omits or adds a die. **Attacked (SPELLS-4.T2a3, D156):** `ON_ATTACKED` uses a grant up on the first attack
roll made against its holder, hit or miss (Guiding Bolt's mark). The roll reads the grant's modifiers first; the target's
`targetEndedEffects` (`attacked`, the action's `makesAttackRoll`) then ends it with the target's damage-ended effects, once
each, on the same receipt (`consumedGrants`, so GM undo restores it). Every attack root passes it: the action, an area or
chosen-creature attack (once per creature, however many rays name it), the movement reaction attack and the Legendary window;
turn effects pass `false`. **Event scope (SPELLS-4.T2k1, D156):** `effectEventScope` (`events/encounterEventHooks`) is the one
home of whose events an effect meets and on whose turn: only its Encounter source's when the lifecycle sets
`fromSourceOnly`, and only during its tick anchor's turn while one tick remains when it sets `activeOnlyOnFinalAnchorTurn`
(null while dormant, or source-only with no source in the Run). The `ATTACKS_AGAINST` contributors carry it and the attack
filters them by attacker and current turn actor; `targetEndedEffects` (`turnActorId`) consumes an `ON_ATTACKED` effect only
within it. True Strike is authored with both; Hunter's Mark and Hex can reuse the same scope for their damage. First Aid and Escape consume at the first commit, so their pending check context freezes the used grants as `consumedGrants` and the pending read names them from it. A Creature's check grants resolve the check's governing ability from the System skill (`checkAbilityCode`). Every
attack path consumes: ordinary actions, movement reaction attacks and Disarm record `consumedGrants` on
their command, and a Legendary Action window deletes its owner's grants at the turn commit when the option
rolled an attack (`attackRoll` on the EXECUTED evidence); only ordinary actions have GM undo. A
grant made at another creature's turn end has no extra tick and ends at the end of the holder's next turn.
An event that ends a condition-owning effect (Invisibility on its holder's attack roll, SPELLS-27.T2, D125) also releases the condition: the planner adds `CONDITION_REMOVE` to the action's source batch (`sourceApplications`, required on both mechanics batch receipts; `endedEffectReleases`), and the root receipt's `endedMaintainedStates` and `restoredConditionIds` give the Concentration and the condition back on GM undo, fenced by the source stream version. Every attack-roll or cast root calls `actionEndedEffects` (`makesAttackRoll`, `castsSpell`; discovery takes several events and ends an effect once): the action, the movement opportunity attack (a reaction child action), the Legendary window (applied in `persistEncounterTurnResources` from the evidence's `attackRoll` and `castsSpell`) and Disarm (a required `sourceApplications` on the `CONTESTED_ACTION` output, applied before settlement from the initiator's held effects); only the action has GM undo. **Cast (SPELLS-27.T3):** `ON_CAST_SPELL` is raised when the source's prepared action casts a spell (`preparedCastsSpell`: a Character's spell or cantrip, or a Creature or Legendary action triggered by a spell attack; only Character casts have a counter level, `preparedSpellCastLevel`). The release rides the batch that carries the caster's own spend: the target batch when the caster is the target (the releases come first), else the source batch (`sourceApplications`). An area or chosen-creature cast carries it on the area root's `sourceApplications` (or on the caster's child batch when the caster is caught), and a countered cast on its root; both roots and their commit inputs also carry `consumedGrants`, so the effects end in the same transaction and GM undo gives them back (`restoreReleasedConditions`). **Reactor casts (SPELLS-27.T3b):** a reaction that casts a spell ends the reactor's own cast-ended effects too. A Shield-style reaction (the reactor is the host action's target) puts its releases on the host's target batch (`targetReleases`) and its grants in the host's `consumedGrants`; a Counterspell puts them on the reactor's spend and records them in the countered root's required `counter.applications`, restored by GM undo with the reactor's slot. `NON_RELEASING_EFFECT_EVENTS` keeps authoring from listing an event whose consumer does not release.

A structured end trigger (`recurrence.endTriggers`, SPELLS-27.T4; since T6 the same list carries the `LIFECYCLE` arm `{ event: 'LIFECYCLE', timing: 'CONSUME' | 'END', code }` that replaced the consume and end event lists, stored unique and sorted by `canonicalActiveEffectEndTriggers`) ends an effect on an event that needs a qualifier. Today the one event is `DAMAGE_TAKEN` with `by` (`ANYONE` or `SOURCE_SIDE`, the effect source and its allies) and the same damage-type filter the reaction trigger uses (`damageTypeFilterDtoSchema`). `targetEndedEffects` reads the action's `DAMAGE` applications on the holder (`resolvedAmount > 0`) and returns the ended effects and their condition releases; the single-action path passes the releases to the holder's batch after the outcome (`damageReleases`, beside the Shield-style `targetReleases` that go first) and the effects through `consumedGrants`, so GM undo restores both by receipt: `actionRevert` gives back the target's `CONDITION_REMOVE` applications named `active-effect.ended` (`restoreReleasedConditions`) and refuses (`REVERT_UNAVAILABLE`) any other removed condition. Only the timed-condition plan can author a trigger.

SPELLS-27.T4b wires every other damage root and adds the actions that end an effect against an enemy. `{ event: 'ATTACK_ROLL' | 'SPELL_CAST', against: 'ENEMY' }` joins `endTriggers` (Sanctuary): `actionEndedEffects` takes a required `againstEnemy` (`actsAgainstEnemy`: any target in a `HOSTILE` relationship to the actor, never `NEUTRAL`) and ends the holder's effect when the action makes an attack roll, or casts a spell (the T3 cast fact), against an enemy; an ally or a neutral target ends nothing. `targetEndedEffects` is called by the area commit (per target, deduped across a creature named twice; `consumedGrants` carries the ended effects, so GM undo restores them), the Legendary window (the planner computes it; `turnResourcesPersistence` recomputes it from live effects and refuses a stored receipt that lacks a planned release), the movement reaction (the mover's ended effects ride the REACTION step's `consumedGrants`) and turn effects (`turnEffectDamageEnded`: an execution's own damage ends the holder's other effects, a later candidate of the same turn expires at its own execution, an earlier one is not ended retroactively; the releases are `active-effect.ended` `CONDITION_REMOVE` applications on that execution, which `turnEffectsPersistence` recomputes and deletes the effects for). Death-save damage is an ordinary `DAMAGE` application folded by `encounterCharacterMechanicsBatch`, so the roots above already cover it. Legendary, movement reaction and turn effects have no GM undo, so they are proved without it.

**Effect-owned temporary hit points (SPELLS-4.T2t, D156).** A Character's `hitpoints.tempSourceEffectId` and a Run actor's `tempHitPointsSourceEffectId` name the active effect whose grant set the temporary hit point pool. Both are optional and absent whenever no effect holds the pool, so stored records need no backfill. One rule home, `schema/shared/temporaryHitPoints` (`temporaryHitPointsAfterGrant`, `AfterLoss`, `AfterRelease`, `AfterEffectsEnd`, `Set`, written through `withCharacterTemporaryHitPoints` and `withActorTemporaryHitPoints`), serves the Encounter mechanics fold, the turn-effect executions, the Sheet reducer, rests and GM undo: a bigger grant replaces the pool and its source, an equal or smaller one is ignored, damage keeps the source until the pool is empty, and a manual Sheet edit (`SET_HIT_POINTS`) clears it. A form's origin keeps its amount but not its source. An effect whose definition carries the `TEMPORARY_HIT_POINTS_OWNERSHIP` state contribution stamps `sourceActiveEffectId` on the `TEMPORARY_HIT_POINTS` applications it makes (`withOwnedTemporaryHitPoints`): the Worker stamps the cast batch with the effect id it mints before settlement, and the target-bound executor stamps each recurring execution. The three existing end paths release the pool beside the owned conditions with a `TEMPORARY_HIT_POINTS_RELEASE` application, which empties it only while that effect is still its source: event ends (`endedEffectReleases`), turn-boundary expiry (`expiredEffectReleases`), and the end of maintenance such as Concentration (`settleCharacterEndedEffects`, `planEncounterMaintenanceOwner`, by the removed effect ids).

**Sequential composition (SPELLS-4.T2t, D156).** The dnd5e compiler accepts one cast of two or more DIRECT `SEQUENTIAL` `ON_USE` entries that share target, test, duration and maintenance, holding at most one grant, at most one recurring entry and at most one immediate heal, as one active effect (`sequentialComposition`). The immediate heal, else the grant, compiles as the cast graph. A recurring entry accepts minute and hour durations, does not fire at cast (`recurrenceDeferred`) and builds its own graph; a `FIXED` recurring heal can add ability modifiers, settled at cast into the `dnd5e.recurring-heal-amount` fact, which `castFactKeys` copies from the cast evidence into the effect's adapter facts. A plan with `ownsTemporaryHitPoints` gives its effect the ownership contribution. The compiled active-effect plan carries all three fields as optional (`characterMechanics`), absent on every other plan. Heroism, Enhance Ability (one `CHOICE` option holding a grant beside temporary hit points) and Regenerate compile this way.
SPELLS-27.T12 adds `{ event: 'ACTION_USED_ON_HOLDER', actionDefinitionIds }` (Sleep, authored with the SRD Rouse basic action): `actionUsedOnHolderEndedEffects` ends, on the target of a basic action another creature uses, the effects whose trigger names that action's definition, and releases the conditions only they held in the target's own mechanics batch, beside the damage ends in the same receipt. Only the single-target action path (`nativeEncounterRules`) consumes it today; the area, legendary, movement-reaction and turn-resource paths do not.
SPELLS-33.T4c adds `{ event: 'INCAPACITATED', of: 'SOURCE' }` (Knight Leadership): the effect ends on every holder when its Encounter source is incapacitated or defeated, which is the source's Concentration end reason, not the holder's `ON_INCAPACITATED` event. `grantsEndedBySourceState` selects the grants (`sourceBoundGrants` lists the candidates). `planNativeConcentration` plans them beside the holder-state ends in `endedGrants`, from each changed actor's reason, so they commit with the source's incapacitation under the same revert fence. `persistEncounterConcentrationChildren` re-derives the source's reason from committed state, refuses a sent grant it does not end, and refuses a commit that omits a grant of a damaged source whose committed reason is INCAPACITATED or DEFEATED. No index answers "which grants did this actor apply", so the scan of holders (one list each) runs only on the commit that drops a creature, never on ordinary damage. The trigger needs an Encounter origin with a source actor.
An `ARMOR_CLASS` grant on a Creature raises its AC through `withCreatureActiveGrantArmorClass`, applied
where movement targets and Cleaving facts are built: fixed bonuses add, then a `MINIMUM_VALUE` floor
(Barkskin's 16) holds. A Character folds the same floor last in `combineDnd5eArmorClass`, after its
shield and bonuses (QUALITY-15.T3y). A fixed `SKILL_MODIFIER` grant (Pass without
Trace's +10 Stealth) raises that skill's stat block total through `withCreatureActiveGrantSkillTotal`,
which `actorContestFacts` applies to every Creature skill check and passive it freezes (Hide, Search,
contests, escapes). A
SOURCE-anchored grant ends when its source is removed from the Run (`planDepartedSourceGrantRemovals`,
applied in `cleanupRemovedActorEffects` and listed in `removedEffects`). A skipped (defeated or
absent (`absence`) actor's turn still ticks both boundaries in the turn commit that skips it, so a
Character removed from an active Run, which only leaves initiative (D82), has its SOURCE grants end
through its skipped turns.

**Departure (D128, SPELLS-28.T1).** A TELEPORT outcome with an off-Scene destination (`LINKED_LOCATION` or
`SPECIAL`) compiles to a target-only `dnd5e.depart-proposal`. Its `DEPART` application sets the chosen actor's
`absence` to `DEPARTED` (any Run actor kind) in the action commit; revert restores it by the before-state. The
skip set and the Tabletop stage read `absence`, so initiative skips the actor and its bound token is hidden
without a Scene write. The GM clears it with `UPDATE_ACTOR returnToInitiative`. In-Scene destinations are T1b.

**Removed from play (D178, SPELLS-4.T2h1).** An actor with any `absence` is untargetable: `evaluateEncounterActionTargetPolicy` refuses it
outright (no acknowledgement overrides) and area resolution (`planNativeLiveEncounterAreaAction`) catches nothing absent.
`REMOVE_FROM_PLAY { keepsTurn }` is an active-effect-plan outcome that compiles to a `PLAY_ABSENCE` state contribution
(Banishment: incapacitated condition plus removal; Etherealness: `keepsTurn`; Imprisonment and Maze: removal, the
ending conditions stay `MANUAL_ADJUDICATION`). A removal on a test's result path carries that path as its plan's
`resultGate` (QUALITY-15.T3u), so it joins a TEST/OUTCOME execution and exists only when the target fails its save;
held alone and until dispelled (Imprisonment), it lasts until the GM ends the effect. The effect store alone sets and clears the holder's absence
(`syncPlayAbsence`, called from `create` and every delete path): `EFFECT` skips initiative, `EFFECT_KEEPS_TURN` keeps it,
and the value is recomputed from the removals still held so overlapping ones return the actor only when the last ends.
`GM_REMOVED` and `DEPARTED` are never overwritten or cleared by an effect ending. A return onto an occupied space is not
modeled; the token stays where it was and the GM moves it.

**Carry-over (D99 Q1 A, SPELLS-5.9).** COMPLETE ends the effects a Run sourced on its Characters
(`endCompletedRunCharacterEffects`: Encounter-scoped grants), alongside the Creature effects ADR 0035
Amendment 30 drops. A Character's own (`OWNER`-scoped) timed grants outlast the Run, and so does a
Concentration grant the Character holds (SPELLS-5.7): COMPLETE detaches it from the Run's maintained state
(`detachMaintainedCas` nulls `maintainedEffectStateId` and `sourceEncounterId`) and stamps
`lifecycle.concentrationCasterCharacterId` with the caster's Character id (`null` for a Creature caster).
`planCarriedOverEffects` keeps the stamp. Then: `planCarriedOverEffects` turns each remaining count into `lifecycle.expiresAtCampaignMinute`, the
Campaign clock's absolute minute at completion plus 6 seconds per remaining round rounded up to whole
minutes, with `remainingTicks: null` so later Runs never tick it. Without a Campaign clock the grant gets no
expiry and lasts until the GM ends it. A timed condition-owning effect on a Character (Hold Person's
Paralyzed, Invisibility) is carried the same way (SPELLS-5.14): its plan takes the target's lifetime scope
like a grant's, `planCarriedOverEffects` selects it, and the turn-effect kernel skips it once it carries
an expiry (`isTurnEffectEligible`). A Creature's condition effect keeps `ENCOUNTER` scope and ends with the
Run. The condition leaves the Character's Sheet when the carried effect ends: the GM-only
`END_ACTIVE_EFFECT` and the caster's `END_CONCENTRATION` Sheet commands strip the conditions only the ended
effects held (`endedMaintenanceConditions`), and the Concentration-caster end paths reach the same helper
through `reconcileNativeMaintenanceOwners`. `expiredCampaignClockEffects` lists the effects (of any kind) a clock minute has
reached. The room has no Campaign clock, so Convex converts them (see
[persistence](persistence.md#encounter-run-storage)). Advancing the Campaign clock ends the carried grants
it reaches on Characters that are not fighting, through the GM-only `END_ACTIVE_EFFECT` Sheet command;
a fighting Character's are checked on the next advance.

**Resume in a later Run (D151, SPELLS-5.13).** A Run's START resumes its Characters' carried effects in the
START's own transaction, before the opening turn is planned (`persistCarriedEffectResumes`, called by the
room's `executeRoomEncounterTurn`). Only a `PREPARED` Run resumes, so a replayed START changes nothing.
The room reads the clock through the `CAMPAIGN_CLOCK` room input, and only when an effect carries an
expiry. `planResumedCarriedEffects` gives each carried `TICKS` grant or condition-owning effect
`remainingTicks = min(initialRemaining, (expiresAtCampaignMinute - now) x 10)` and drops the expiry, so
the turn kernels count it again from the next turn boundary; a result of zero or less ends it like an
expired grant. A grant carried with no expiry (no clock at completion) stays untimed, and no clock now
resumes nothing. A carried grant's `SOURCE` anchor names an actor of the earlier Run, so it counts on its
holder's turns instead (`grantAnchorActorId`), and the departed-source removal skips it. Tick writes
spread the stored lifecycle, so the caster stamp survives every count. Not resumed: a Character that joins
an already `ACTIVE` Run, and a carried effect held only through a worn form.

**Reinstated Concentration (D151, SPELLS-5.12).** After the resume, the same START gives a carried caster
who is a Character actor of the Run back the Concentration their surviving carried grants are stamped
with. `planReinstatedConcentrations` groups the Run's Character-owned, unlinked, stamped effects by caster,
keeps the casters in the Run, and builds one maintained-state descriptor each from the System
Concentration definition (`requireInstalledConcentrationMaintenanceDefinitionId`, read only when a caster
reinstates) with `provenance: { kind: 'CARRIED', casterCharacterId }`. `persistCarriedEffectResumes`
creates the state on the caster's actor and relinks each grant (`relinkCarriedCas`), so damage stages a
Concentration check and every loss path (failed check, incapacitation, edit or chosen end) ends the grants
as dependents through `applyLiveConcentrationCleanup`, which also records the caster in
`concentrationCasterCharacterIds` when the ended state is `CARRIED`. At COMPLETE the relinked grants carry
over again through the usual detach. A turn effect under a `CARRIED` state binds by its caster stamp, not
its origin (`requireTurnMaintainedStates`). An `ACTION` provenance names the creating action and
occurrence; the receipt's `priorState` names neither (its checksum pins the prior descriptor). Not
reinstated: a caster whose stamped grants all sit on Characters outside the Run.

**Listing and ending (D99 Q2 A, SPELLS-5.8).** `listActiveGrantListings` lists a holder's grants (label,
whether the source was hidden, the Encounter actor whose action gave it, rounds left or the carried expiry
minute, and its polarity), one row per effect: its `MODIFIER_GRANT`, else its `PLAY_ABSENCE`, each of which
freezes the source label and hidden flag at creation (QUALITY-15.T3af), so the GM sees and can end a removal
from play (Imprisonment) on a Character or a Creature. A removal grants no modifier and lists as NEUTRAL; `hideActiveGrantSources` nulls a hidden source's label and source actor for everyone
but the GM and keeps the polarity (D110); it also nulls a source actor the player's projection does not
list (ATTACK-17.3), so the id never reveals an unseen actor, and the Sheet, which lists no actors, names none.
The VTT token status list names another actor's grant by that
source (a mark reads "Mark from <marker>", VTT_UI-1.3).
Polarity is BENEFICIAL or HARMFUL only when every piece of the grant reads that way for its holder, otherwise
NEUTRAL; it is derived from the frozen modifiers and senses, never authored, and the VTT status ring colours by it. Encounter actors carry them as `activeGrants`
(none on a COMPLETED Run, which reads no effects), shown on the token, the turn tracker and the drawer; the
Sheet overview carries them too. The Campaign owner ends an active effect by hand, of any kind, under one
rule (`isEndableByHand`, QUALITY-15.T3ae): any effect but one a Concentration maintains, which ends only
with that Concentration. A Character's ends through `END_ACTIVE_EFFECT` (gated on Campaign ownership, not
on the Sheet viewer, so it works on the GM's own Character per D92) and a Creature's through
`UPDATE_ACTOR.endActiveEffectId` (`endEncounterActorEffect`). Both end through the effect store's
`deleteCas`, so its end hooks run (a removal from play ends, `syncPlayAbsence`). Each listing carries
`endable` from the same rule, and the drawer and Sheet offer End only on an endable grant. Only grants are
listed: an effect with no grant (a removal from play) carries no label to list it by. Ending an effect has
no GM undo.

**Hit grants and reactions (D99).** An attack's `ON_HIT` or `ON_CRIT` `APPLY_GRANT` stays out of the
two-phase TEST/OUTCOME graphs, like an on-hit relationship: `modifierGrantPlan` makes it the attack's one
active-effect plan (more than one hit grant, or a grant beside a relationship, is unsupported) and records
`dnd5e.grant-authored-path`, and `prepareRecurringActiveEffect` applies it only when the TEST's result path
reaches that path (a critical hit reaches both). A TEST/OUTCOME action accepts grant plans only. A
`REACTION_COUNT SET_VALUE 0` grant suppresses the reaction-allowance capability
(`encounterActiveGrantCapabilitySuppressions`, read by `resolveEncounterRuleCapabilityStates` beside
what the holder's conditions suppress; a hold suppresses nothing itself, and its condition does), so its holder is offered no movement reaction while the grant lasts.

**Granted extra Actions (ATTACK-9.3).** Action Surge is a core-authored free self action that spends its
charge and applies a `TURN` / `END_OF_TURN` `ACTION_COUNT SET_VALUE {amount: 2}` grant. The System's ACTION
binding names `grantedCountDomain: 'ACTION_COUNT'`, and `resolveActionAllowance` takes
`max(allowance usage.maximum, activeSetValueGrantMaximum(holder effects, 'ACTION_COUNT'))`, so the economy
offers exactly one more Action while the grant lasts. `SET_VALUE` is idempotent: a second Surge on the same
turn adds no third Action. The next turn's refresh may reset a `used` above the base maximum
(`turnResourcesPersistence` validates the equality of `encounterRuleUsageUsed`, not an upper bound).

**Actor links (D129, SPELLS-28.T3).** A `TELEPATHIC_LINK` outcome compiles to `dnd5e.actor-link-proposal`
and an `actorLinkContribution` on the active-effect plan (link kind, outcome id, Intelligence floor, duration
counted at the end of the target's turn). The plan has no members of its own: the chosen-creature commit
(`completeAreaCommit`) supplies the creatures the cast reached, and `prepareEncounterActionEffectPlans` writes
one `ACTOR_LINK` state contribution (members sorted) per target, or none when fewer than two were reached. The
effects are persisted per child in `areaCommitPersistence.ts` and deleted with it on revert. The contribution
has no gameplay effect; it is provenance that ends at the duration.

**Timed GM rulings (D187a, QUALITY-15.T3).** A lone `MANUAL_ADJUDICATION` outcome with a duration (Suggestion's
"8 hours" on a failed save, Detect Thoughts on use) still compiles to its manual-adjudication proposal, and its
lifetime is a timed plan (`timedRulingPlan`) carrying a `rulingContribution` (the ruling outcome id, label and
instructions), frozen as the duration graph. The plan is gated to the ruling's result path like a link or a form, and
maintained by the spell's Concentration; the entry-point compiler admits it beside a TEST/OUTCOME plan, as it does a
grant, repeated save or form. `prepareEncounterActionEffectPlans` writes one `GM_RULING` state contribution
that freezes the ruling text for the GM; each counted turn applies nothing and the turn pass expires the effect after
the last one, an until-dispelled ruling (Arcane Lock) lasting until the GM ends it. Ending the Concentration ends the
effect, and the action's undo removes it. A sibling that lasts no longer than its use (Channel Divinity's Destroy Undead kill beside
"Turned", QUALITY-15.T3h) resolves as a normal test outcome while the ruling is held; a sibling with a duration,
lifecycle or maintenance of its own is not held this way, nor is a ruling longer than `MAX_ACTIVE_EFFECT_TURNS` (Geas's 30 days).

**Object manifestations (QUALITY-15.T3j).** A lone `MANIFEST` / `OBJECT` outcome with a duration (Light's 1 hour,
Continual Flame until dispelled) compiles to `dnd5e.object-manifestation-proposal` and an `objectManifestationPlan`
(`effectActionObjectManifestation.ts`) carrying an `objectManifestationContribution`: the outcome id, the object's
label, its light radii and properties and its attachment, frozen. Light's GM ruling stays a cast-time proposal node
beside it (`rulingSequence`); the executable manifest entry owns the plan, with one duration, the authored
Concentration if any, one expiry and one undo. `prepareEncounterActionEffectPlans` writes one `OBJECT_MANIFESTATION`
state contribution; each counted turn applies nothing, the effect ends with its duration, and an until-dispelled
manifestation lasts until the GM ends it. The Scene half (QUALITY-15.T3j2, **current**): `actorEmittedLight`
(`actorLight.ts`) reads the actor's held `OBJECT_MANIFESTATION` contributions from its active effects, for every actor
kind, and a lit one attached to the source, primary target or touched object sheds its light from that actor's token
(a placed space or a shaped light does not). The Scene vision composition, the movement inputs and Convex's turn
capture each read the actor's effects in their own transaction, so the light starts with the effect and ends with its
duration, dispel or undo; the vision-revision triggers on effect writes already refresh the Scene cache. The compiler names no spell; any `MANIFEST` / `OBJECT` with these fields compiles the same way.

**Attached objects that deal damage (QUALITY-15.T3t2).** A test whose result path authors one `MANIFEST` / `OBJECT`
attached to the `PRIMARY_TARGET` (no duration, lifecycle, shape or light) with one component naming one holder turn
boundary and one behavior that rolls one dice damage on use compiles to `attachedObjectDamagePlan`
(`effectActionObjectManifestation.ts`), the lifetime aspect's `ATTACHED_OBJECT` kind, checked right after
`SEQUENTIAL`; its plan needs no cast level, so the source compile detects it too. `START_OF_ATTACHED_TARGET_TURN` recurs at the start of each of the
holder's turns until it ends (`initialRemaining` null); `END_OF_ATTACHED_TARGET_NEXT_TURN` fires once at the end of
the holder's next turn. The damage row the descriptor's cast level reaches is frozen into the plan's own dice graph
(`attachedObjectDamageGraph`, `castLevelDiceDamage`, `effectActionCastLevelDamage.ts`, shared with a repeated save's failure damage), node
`attached-object-damage`, and the turn kernel rolls it through `interpretDirect`; only a held object's
`object-manifestation` node (`HELD_OBJECT_NODE_ID`) stays hold-only. A repeatable `FOLLOW_UP_CHECK` on the same
result path that ends on success is the plan's `conditionEscapeContribution` (`followUpCheckEscape`), so the
holder escapes the object through the one escape path, which removes no condition. The test keeps the action's other
entries, which must be damage (Acid Arrow's 4d4 on a hit, half on a miss); the manifest and its check are the plan's
(`isActiveEffectPlanOutcome`), and a test left with no outcome of its own (Alchemist's Fire) selects no OUTCOME graph.
The entry-point compiler admits an object plan beside a TEST/OUTCOME execution. Acid Arrow and Alchemist's Fire compile this way; no item or spell is named.

**Creature forms (D130, SPELLS-28.T2).** A `MANIFEST` / `CREATURE` outcome with `forms` compiles to
`dnd5e.creature-form-proposal` and a `creatureFormContribution` on the active-effect plan (forms with a per-form
`maxTargets`, the duration, `excessDamageCarriesOver`). The chosen target is `{ kind: 'ACTORS', actorIds, formId }`;
the room (`readChosenFormCreature`) refuses a missing form, a Character and more creatures than the form allows, and
reads the form Creature (the Worker through `LiveCaptureReads.readFormCreature`, persistence re-reading the created
effect's `creatureId`, both via `actorFormEntry`). `enterActorForm` swaps the form's snapshot, `sourceId`,
`sourceRevision` and hit points into the actor and keeps the origin in `form`; `revertActorForm` is the one,
idempotent way back. A form ends when its hit points reach 0 (the pure plan in `planEncounterMechanicsBatch`, the
excess carried per `excessDamageCarriesOver`), when its effect is deleted (the `effectStore` delete hook reverts the
actor: duration end, dismissal), and on cast undo (`actionRevert` deletes the form effect before it restores hit
points). `writeRunActor` deletes the form effect of an actor that has left its form. The origin snapshot is kept by
checksum (`formOriginSnapshotChecksum`); `form` is required and nullable, and `actorFormMigration` migrates dev rows.
A Concentration that deletes the effect directly must route through the same delete (T4).

**Form retention and form lifecycles (D191, SPELLS-4.T2s).** The ability scores a form keeps are authored on the form
effect (`retainedAbilityDefinitionIds`, the selectMulti "Retained Ability Scores"), compiled into the contribution's
required `retainedAbilityIds`, and applied by `enterActorForm` (`withRetainedAbilities`) from the wearer's own scores;
nothing System-wide decides retention. Polymorph, True Polymorph and Giant Insect keep none; Animal Shapes and
Shapechange keep Intelligence, Wisdom and Charisma. A form effect also admits the lifecycle's `holderEnd` and
`endOnConditionIds`: `stateBoundGrants` includes every creature-form effect, so an Unconscious edit ends a form that
names it (`grantsEndedByHolderState`), and an `END_HELD_GRANT` of a form's own effect reverts its wearer in both the
Worker's next rule facts and the committed projection (`revertActorForm`). Size caps, per-target forms and re-forming
stay GM rulings authored beside the outcome. `encounters/formRetentionMigration:run` gives each stored creature form `retainedAbilityIds: []`
and `retainsProficiencies: false`, and re-checksums its definition (idempotent).

**Form proficiencies (D191, SPELLS-4.T2s2).** Whether a Character keeps its own proficiencies in a form is authored on
the form effect (`retainsProficiencies`, the toggle "Retains Proficiencies"; absent compiles to `false`) and frozen on
the `CREATURE_FORM` contribution. Shapechange (and Wild Shape) keep them; Polymorph, True Polymorph, Animal Shapes and
Giant Insect do not. `buildMovementTarget` reads it through `formRetainsProficiencies`, which refuses a form whose holding
effect is missing. A form that does not keep them builds the Character's target from the Creature path on
`characterFormCreatureView`: its save rows replace the policy's `savingThrowDefinitions` (effect saves and held saves such
as Concentration), its damage defenses and immunities replace the Character's, and `MovementTarget.formCreature` makes
checks and contests (`actorContestFacts`, the Disarm defender's totals and size) read the stat block. The Sheet's
conditions, Concentration and hit points, and excess damage, stay the Character's.

A hit on any Character in a form changes the form's hit points and leaves the Sheet's version as it was, so
`foldCharacterBatch` marks the receipt's target transition `inForm`. The `CHARACTER_MECHANICS_BATCH` refine then lets a
hit point or death save change stand with or without a Sheet version (a form that ends carries its excess onto the
Sheet); a condition or any other change still needs one (SPELLS-4.T2s2).

**Grappled outcomes (D105).** An `ACTOR_RELATIONSHIP` outcome carries a required `heldAtOnce` and optional
`ESCAPE_CHECK` (allowed skill or ability checks; a `FIXED` or `CONTEST` DC) and `TARGET_SIZE_RANGE`
modules. Holds are counted per `relationshipOutcomeId`: planning refuses a new hold when the source already
holds `heldAtOnce` other actors through that outcome. The effect planner applies the relationship's
conditions from its frozen `relationship-state` graph, which is not part of the action trace, so a
Character target's `CHARACTER_MECHANICS_BATCH` binds each of those `CONDITION_APPLY` applications to the
batch's own active-effect CREATE receipt (`frozenGraphNodeId`) and the TEST's result path rather than to a
kernel trace.
A hold ends on its own when its source can no longer act or its held creature stands beyond the reach it sealed (`encounterEndedRelationships`, D152), unless it carries a `SOURCE_INDEPENDENT_HOLD` module: that lifetime fact, authored on the relationship (a net, SPELLS-4.T2m2b), skips those two ends and nothing else, so only an escape or a rescue (or a separately authored end) releases it.

**Gated holds and held-only actions (D93, ATTACK-7.T8).** An `ACTOR_RELATIONSHIP` outcome's optional `appliesWhen`
(an attack-slot condition) gates the hold on the open Attack action: the planner evaluates it with
`attackSlotConditionHolds` over the attacks of `encounterAttackActionAttacks`, and outside an open Attack action it is
false. A `SINGLE_TARGET` selection with `heldBySource` is offered only on creatures the source holds
(`encounterHeldActorIds`); `prepareEncounterActionMechanics` refuses any other target. An `ON_USE` relationship needs
no roll and applies on use.

**Drag (D105, ATTACK-7.T7).** An outcome's `TARGET_DRAGGED` module makes its hold drag: the SRD Grapple and
the creature grapple riders author it. `encounterMovementDrag` finds the actors the mover itself holds through
such a hold (one level deep; nothing keys on the Grappled condition) for a voluntary, automated move. Each held
token moves by the mover's displacement in the same Scene move, spends no movement and provokes no opportunity
attack, and the mover's path ignores it as an obstacle. The drag doubles the mover's cost on top of the D154
maximum (difficult terrain costs ×4) unless every held creature is two or more sizes smaller; an unknown size
counts as not smaller. A mover stopped mid-path drags only the walked part. The room refuses a drag
(`MOVEMENT_BLOCKED`, "Release the grapple first.") whose dragged path is blocked or ends on an occupied place.
The Scene effects a drag crosses are not refused (D170, SPELLS-4.T1k): `evaluateEncounterSpatialMovementRuleBatch` takes
`draggedTokenIds` and, beside the mover's candidates, collects each dragged token's `FORCED` candidates along the mover's path
translated to its own place, merged in `compareSpatialMovementCandidates` order. They settle in the mover's one spatial pass
(same dice, pending prompts, Concentration checks, receipts under the move's command and projection), so a dragged creature's
0 hit points or STOP interruption stops the whole drag at that contact, and the Scene undo refuses the move because it recorded
receipts. The list is recomputed from the live holds on every segment and resume, so no snapshot field carries it.
A `SOURCE_FOLLOWS_TARGET` relationship rides the same drag the other way (MOVE-4.T2b1): when the creature holding it
moves voluntarily, `encounterMovementDrag` carries the relationship's source (a creature clinging to it) along the same
displacement, with the same path checks and one undo, but a follower never doubles the cost. The room also lets a mover
cross and end inside the space of each creature it follows (derived from the live relationship; nothing is stored).
Forced movement carries no follower. A won passage contest whose rule seals `successMovement: 'ENTER_BLOCKER_SPACE'`
(the SRD climb, MOVE-4.T2b2) ends the move inside the blocker's space: the receipt audits `enteredPosition`, the
response's terminal result is that position one Scene version on, and `terminalMovementPathEnd` binds it to the audited
contact where the walked path (cost, fog, the stored geometry check) ends.

**Escape against a fixed DC (D105, ATTACK-7.3).** A holder whose own Encounter effect carries an
`ESCAPE_CHECK` module (`dc.kind === 'FIXED'`, `actorKinds` including `TARGET`; the authoring schema and node map offer an Escape only `FIXED` and `CONTEST`) can spend the module's
authored `activation` to try to break the hold (`findEncounterHolderEscape`). `prepareEncounterEscapeCheck`
freezes the check for one allowed `skillIds` or `abilityDefinitionIds` entry: a Creature holder's total
comes from its `checkTotals` or, for an ability check, its score through the shared `abilityModifier`
(`actorContestFacts` reads both); a Character's from its rules. It then runs the same d20 core as First Aid
(`encounterBasicActionCheck.ts`, trigger `BASIC_ACTION_CHECK`, so the roll prompt reads "Escape: <check>
DC n"), with the pending context `ENCOUNTER_ESCAPE_CHECK` and the output `ESCAPE_CHECK` (`ESCAPED`, `FAILED`
or `ALREADY_ENDED` when a prompted roll settles after the effect ended). A total at or above the DC ends the
effect: `encounterEscapeEndedConditionIds` names the conditions only that effect owned (the effect's
`CONDITION_OWNERSHIP` contributions through `endedMaintenanceConditions`, so a condition another remaining
effect retains stays), and `encounterActorsAfterEscape` strips them from a Creature holder. A Character's
conditions live on its Sheet, so the room's plan does not carry them; persistence removes them with the
effect (`endEncounterEscapedEffect` reconciles the maintenance owners on the Character's stream). The
commit re-derives the escape from the holder's stored effect (`escapeEffectVerification.ts`) and refuses a
plan whose DC, check, module or spent allowance the effect does not carry. A failure only spends the
activation.
A Help on the escaper applies to the escape check and is used up with it.

**Contested escape (D152, ATTACK-7.3).** A holder effect whose `ESCAPE_CHECK` has `dc.kind === 'CONTEST'`
(`findEncounterHolderContestEscape`) is offered as an escape with `dc: null`. The `ESCAPE` command then runs
the one contest path (`prepareEncounterEscapeContest`, `planNativeLiveEscapeContest`): the escaper is the
initiator with its picked check, the effect's source is the defender with the contest's authored checks, the
origin is `ESCAPE` (`activeEffectId`, `initiatorCheckDefinitionId`, `actionLabel`) and the source is
`HELD_EFFECT`. It commits the one `CONTESTED_ACTION` output with `policy: null`. `settleContestEscape` spends
the activation; an escaper win ends the held effect through `endEncounterEscapedEffect` and records
`RELATIONSHIP_ENDED` (`endedEffectId`, `removedConditionIds`); a loss or tie keeps the hold. No hostile engagement
applies. Undo refuses a contested escape like other contests.

**Freeing another creature from a hold (ATTACK-7.9).** An `ESCAPE_CHECK` whose `actorKinds` include
`CREATURE_WITHIN_REACH` lets a creature other than the held one attempt the escape. `ESCAPE` gains an optional
`heldActorId` (the schema refuses `heldActorId === actorId`; absent, the actor escapes for itself), the escape
choice DTO carries `heldActorId: string | null`, and the pending context and `ESCAPE_CHECK` output carry it when
a rescuer rolls. `findEncounterRescues` lists the holds the actor may break: a `FIXED`-DC module allowing
`CREATURE_WITHIN_REACH` on another creature that stands within the reach the hold sealed
(`encounterActorsWithinReach`, the same footprint measure as `encounterEndedRelationships`, on the Run's bound
Scene), excluding a hold the actor itself applied (letting go is a release) and a pair the Scene does not place.
The planner resolves `activeEffectId` against the held creature's effects and refuses an effect not on
`heldActorId`. The rescuer rolls its own check (`findEncounterHolderEscape(effect, 'CREATURE_WITHIN_REACH')`
re-derives it at commit), spends its own activation, and a success ends the effect on the held creature through
the one escape end path. A zone's `CONDITION_ESCAPE` is held-creature-only. A rescuer that is itself held may
still free another creature. Undo follows the escape rule: a failure returns the activation, a success is refused.
**Unsupported:** a `CONTEST` DC with `CREATURE_WITHIN_REACH` is not offered to a rescuer (the contest path is the
held creature against its holder); `encounterRescues.test.ts` proves the omission.

**An effect's own check escape (QUALITY-15.T3t).** A held-conditions plan (`timedConditionPlan`) whose result
block also authors one `FOLLOW_UP_CHECK` that is repeatable, ends on success (`END`), continues on failure
(`CONTINUE`), has a fixed DC and names an ability or skill (no tool) compiles that check into the plan's
`conditionEscapeContribution` (`followUpCheckEscape`); any other follow-up check beside conditions still refuses.
The effect persists it as a `CONDITION_ESCAPE` carrying `escapeOutcome { outcomeId, actorKinds }`, which the
schema allows only beside a `CONDITION_OWNERSHIP` or, with `escapeOutcome`, an attached `OBJECT_MANIFESTATION`
(QUALITY-15.T3t2; a zone's escape keeps `heldBySpatialEffectId` and no `escapeOutcome`). The escape bounds conditions with no duration, like Concentration does. `findEncounterHolderEscape`
offers it to the held creature (`escapeSourceId` = the check outcome id, `zoneLabel` null), and
`findEncounterRescues` offers it to another creature when `actorKinds` allows `CREATURE_WITHIN_REACH`, within the
rescuer's own reach, taken as Touch (5 ft) because no actor reach model exists. Settlement is the one escape path.
**Unsupported:** moving the freed creature out of the area, and a rescuer's reach longer than 5 ft.

**Contest outcomes (D105, ATTACK-7.6, D173).** A CHECK action with a `CONTEST` dc whose `ON_CHECK_SUCCESS` outcome is
any outcome the test-outcome specializer admits (`isCheckOutcomeAction`; Shove, or a homebrew contest whose win deals
damage) compiles to `TEST_OUTCOME`: the test is the contest graph, the outcome the specialized `ON_CHECK_SUCCESS` path. An outcome authored as a CHOICE is picked with
the attempt through `target.choiceOptionId`; `prepareEncounterActionSource` narrows a capability source (basic
action, Creature) to the picked option (`pickedCastChoiceEffect`), and the basic-action choices offer the options.
On a win the room runs the outcome graph through the shared planner (`planNativeTargetOutcome`, `nativeTargetOutcome.ts`). Its dice roll in the action roll window: an
initiator who auto-rolls has them rolled at once, otherwise the occurrence pauses on an `ACTION_OUTCOME_EVIDENCE`
prompt for the initiator, stored as the outcome continuation beside both contest rolls, and the answer resumes it.
Every application goes through `planEncounterMechanicsBatch` and settles one generic `TARGET_OUTCOME` transition
(`mechanics`: the target's `targetTransition` and receipt `applications`, or null; `forcedMovements`) on the
`CONTESTED_ACTION` output. The shared settler `settleTargetOutcome` (`targetOutcomeSettlement.ts`) re-applies the
receipt applications in Convex and refuses a checksum mismatch, and the commit lands a push through `applyForcedMovements`, recorded on the `RESOLVE_ACTION` command (D157). Undo refuses it like other contests. A
won outcome whose push owes a destination pick (D157) pauses the contest as `contestPhase: 'DESTINATION'`: the sealed
choice from `holdForForcedMovementDestination` holds the settled outcome completion, so the resume restores it
(`planNativeTargetOutcome` `held`, fenced by its facts and published checksums) instead of re-rolling, and settles the
answered square with `settleForcedMovementDestination` before the commit.

**Check outcomes (D173, RULES-2.T6e3b1a).** A CHECK action with a `FIXED` dc whose `ON_CHECK_SUCCESS` outcome is not a
check-settled kind (CONCEAL_FROM_OBSERVERS, DETECT_CONCEALED) compiles to `TEST_OUTCOME` the same way, with
the d20 check graph (`createDnd5eCheckDefinition`) as its test. The room freezes the actor's check, rolls it, and on a
success runs the same `planNativeTargetOutcome` (its test roll mode is the check's). It commits one `CHECK_ACTION`
output (`check`, `d20`, `outcome` SUCCESS or FAILURE, and a `TARGET_OUTCOME` or `NONE` `stateTransition`) in a
`CheckActionSettlement`, and Convex settles it through `settleEncounterCheckAction`, which re-applies a success through
`settleTargetOutcome` and lands its pushes like an action's. A roller whose preference does not roll for them, or who
holds after-roll check dice, gets a pending `ENCOUNTER_CHECK_ACTION` occurrence (RULES-2.T6e3b1b) in its `CHECK` phase,
which carries the root command (`commandJson`). Their d20 opens a d20 window (`CHECK_ACTION` source) on held dice or
settles the check; a success re-prepares the action from the root command on the room's current inputs
(`prepareNativeLiveRootActionMechanics`) and runs its outcome, which pauses in the `OUTCOME` phase on its dice
(`ACTION_OUTCOME_EVIDENCE`) unless the roller's preference rolls them. The room plans each answer
(`planNativeLiveCheckActionResponse`); Convex records a pause through `persistEncounterCheckActionPause` and the settled
check through `persistEncounterCheckActionResponse`, whose pushes join the root `RESOLVE_ACTION`. Every pending d20 (check action,
concealment, Escape) is answered by the one Worker step `answerNativeD20Check` (`apps/session-worker/src/nativeD20Window.ts`,
SPELLS-31.T4c1a2): it opens the window or returns the settled d20 and the die it spent. A concealment or Escape window opens
through `persistEncounterCheckD20WindowOpen` (room plan `D20_WINDOW_PAUSE`) and its answer settles through that check's
response commit; the spent die ends after the settle, and on an `ESCAPE` root it joins `receipt.consumedGrants` for undo. Undo returns the check's
economy, feature charges and grants and, for a success, inverts its outcome's mechanics behind the generic
`targetOutcomeTransition` stream-version fence (RULES-2.T6e3b2).

**Creature feature checks (D173, RULES-2.T6e3b1c).** A Creature feature authored with a `FIXED`-dc CHECK runs the same
check action; a contest, a concealment check or a stabilizing check stays a basic action's (`checkActionSource` refuses
the rest `SOURCE_REQUIREMENTS_NOT_MET`). The check context, the `CHECK_ACTION` output and the commit input name their
`source`, `BASIC_ACTION` (the catalogue entry's id, version and checksum) or `CREATURE_FEATURE` (`ownerFeatureId`,
`effectId`, `compiledEffectChecksum`). The room spends the feature's charges with the action
(`nativeSourceFeatureResourceReceipt`), and the commit carries the `featureResourceConsumption` receipt. Convex
re-resolves the feature from the actor's snapshot (`admitCheckActionSource`), admits the receipt only at the authored
cost or, under an acknowledged `RESOURCE_UNAVAILABLE`, the charges that remained, and spends it through
`settleActionSourceSpend`, the creature action cost path. The check receipt keeps the charge receipt for undo.

**Spell candidate checks (D182/D182a, SPELLS-4.T2f1b1).** A spell's own ability checks run through the same check
action with a third source, `SPELL_CAST` (`castOccurrenceId`). The pending context may carry `candidates`: a frozen,
ordered `entries` list (`effectId`, `dc`) and a `cursor` naming the entry now waiting (`check.dc` is that entry's DC).
One roller prompt asks for one candidate's d20 through the single d20 settlement, and only a settlement moves the cursor.
The settled output names the candidate (`candidateEffectId`); the commit input's `settlement.candidate` carries the effects
that success ended (the candidate and what is linked to it, with their releases applied in the same mechanics batch) and
the `next` pending snapshot, or `null` after the last candidate. `readCandidateStep` admits a step only when the output
names the waiting entry, a success ended that entry and a failure ended nothing, and the next snapshot is the same
occurrence's `CHECK` phase with the same entries, a later cursor and the same frozen check. The ended effects are
deleted in the roll's transaction, and the occurrence stays pending with the next snapshot (or completes). A candidate
that ended before its turn is skipped with no roll (the Worker's `planCandidateStep` chooses `nextCursor`). The cast's
`RULE_OCCURRENCE` root holds an optional `checkOccurrenceId` so response admission and undo find the check occurrence
(`storedCheckOccurrenceId`); undo refuses a `SUCCESS` that ended an effect and a pending or void check is answered by
the roller, never voided silently (`occurrenceVoid`).

**Cast-time pend (SPELLS-4.T2f1b2).** `planEndEffects` returns the ordered `offer.checks` (effects above the slot, by level then
creation) and the Worker's `planEndEffectsChecks` freezes the caster's d20 for the first entry's DC (`levelCheck`: ability and
`baseDc`; the DC is `baseDc` plus the effect's `originLevel`) and builds the `CHECK` snapshot under the cast's own command id.
The commit input carries it as `spellCheck`; `insertSpellCastCheck` validates it against the cast (command, actor, cursor 0, first
DC, source `SPELL_CAST` naming the cast occurrence, no Concentration pend in the same commit) and inserts the PENDING check
occurrence, and the cast's result shows the pending d20. Each candidate's roll card id carries its cursor so the shared
occurrence can card more than one roll. Dispel Magic is authored from this (`END_EFFECTS` `scope: 'ALL'`, a `SLOT_LEVEL`
selector, `levelCheck`); its closed rule kind is deleted. Limitation: the frozen d20 needs the caster's Character facts, so a
monster caster cannot yet roll the check. Proofs: `encounterEndedEffectRelease.test.ts`, `endEffectsAuthoringParity.test.ts`,
`coreOptionSpells.test.ts`, and the room journey `apps/session-worker/test/nativeRoomDispelMagic.test.ts` (same-commit end,
skip of an ended candidate, replay, undo, void refusal).

**Speed, hit point and sense grants (D99).** A `MODIFIER_GRANT` contribution carries modifier
operations and granted senses (`senses`, required; the SRD Darkvision spell is a 60-foot sense with no
modifier). A Character holder folds both through `withCharacterActiveGrants`; the room's scene vision folds
them before it draws the Character's senses. A Creature holder's speeds read `withActiveGrantSpeeds`, and
its maximum and every Character's read `effectiveHitPointMaximum`: the stored maximum plus `HIT_POINTS_MAX`
grants, then D79 reductions. When a grant ends, `planEncounterMaintenanceOwner` clamps current hit points to
the new maximum, and room Character reconciliation and Sheet rests bound hit points by the same maximum, so a
held grant's hit points survive them. The tabletop movement readout gives each speed type its own allowance and follows
speed grants. The speed type a move names (`MOVE_SCENE_TOKEN.speedId`, stored on the turn movement row) selects the allowance shown; `used` is the single total, so remaining feet at a type is that allowance minus `used` (SRD Using Different Speeds). Slot-scaled amounts (Aid's `SPELL_SLOT_LEVEL`) need cast-time resolution, so
`modifierGrantPlan` leaves them manual until spell casting (SPELLS-8) supplies it.

**Length modifiers (D112).** `SPEED` and `SENSE_RANGE` modifier payloads are typed lengths (`modifierLength.ts` parses
them; anything else throws). `evaluateDnd5eCharacterModifiers` turns each into feet, and
`characterMovementAndSenses` and `withActiveGrantSpeeds` convert the net back into the base's unit through the shared
`feetInLengthUnit`, floor it at 0, and pick the winning `SET_VALUE` speed through the one `widestLengthByKey` fold; a
speed with no base takes that modifier's unit. `resolveSpeedsFeet` reads speeds strictly against the System speed
vocabulary: Character record stats pass `registry.system.speeds`, and `encounterHolderState` takes the same list as
`speedDefinitions` (the worker's `INPUTS` capture, persistence's `requireSystem`). Publication owns the refusal, so a
malformed or out-of-vocabulary speed at read is an invariant failure. Displayed lengths round through the shared
`roundLengthForDisplay` (three decimals); stored and computed amounts never do.

**Speed equal to another speed (SPELLS-4.T2o).** A `SPEED` `SET_VALUE` payload is either a typed length or `{ equalsSpeedId }`
(`speedEqualsPayloadSchema`): the granted speed takes the length of the holder's other speed, in that speed's own unit
(Spider Climb's climbing speed, Alter Self's swimming speed). `widestLengthByKey` resolves it through a `speedLength`
callback: the Character policy passes the holder's base (or override) speed and `withActiveGrantSpeeds` the holder's
typed speeds. It names the _base_ speed, so a bonus to the named speed or a replacement of it does not carry over; a
holder that lacks the named speed gets nothing. Bonus, penalty and fraction payloads stay lengths and fractions.

The Sheet `MOVEMENT` `SPEED_OVERRIDE` adjustment is the same typed length, like the sense `RANGE_OVERRIDE`.
`buildCharacterMovementRuleFacts` hands the policy each speed as `base` (a length, or `null` when the Character holds
none) and `override`; a speed with neither is never listed, and `characterMovementAndSenses` throws on a fact with
neither. The override is converted into the base's unit, or kept in its own unit when there is no base. The Movement
panel marks a System speed the Character does not hold `NOT_HELD` (its editor still adds it) and carries the held
unit as the editor's `defaultUnit`, so the Sheet input offers an amount and a unit starting in the speed's own unit.

**Concentration grants (D99).** A grant whose result block names a `maintenanceDefinitionId` plans the
same `SOURCE_ACTOR` maintenance policy as a maintained recurring effect (`maintenancePlan`), so it is a
dependent of its source's maintained state and ends with it on a failed check, D95 incapacitation or a
replacing Concentration, through the generic dependent removal. A maintained grant on a
Character holder is `OWNER`-scoped from creation yet keeps its `sourceEncounterId` and
`maintainedEffectStateId` while the Run lives; a Creature holder's stays Encounter-scoped. When the Run
completes the link is detached and the grant carries over (see Carry-over). A carried grant ends when its
stamped caster starts another Concentration: `planConcentrationCarriedGrantEnds` picks the Character-owned
effects stamped with the caster (a null stamp is never ended); `prepareEncounterActionMaintenance` takes them
through `readCarried` and adds them to `removed`, and the receipt lists them as `endedCarriedGrants`
(CHARACTER-only, included in `characterOwnerTransitions` so the hit-point clamp and stream bump still run).
The room (`loadCarriedHolder`) loads each holder as a fenced target, on both the action and the
movement-reaction paths. `actionRevert` refuses a receipt with ended carried grants as a replaced
maintained effect. The same seam records the caster in the Run row's `concentrationCasterCharacterIds`
(`recordConcentrationCaster`; the stored command keeps `addedConcentrationCasterId` so the GM's undo
removes only an id that command added), which the checkpoint reads to end the caster's carried grants on Characters
outside the Run (see [persistence](persistence.md#encounter-run-storage)). The movement-reaction receipt
accepts an owner transition for a holder whose carried grant ends.

**Concentration is derived from the spell (SPELLS-8.T5).** A spell with the `CONCENTRATION` attribute marks each
compiled Effect group `requiresConcentration` (`compileSpell`), so an authored Concentration spell needs no
`maintenanceDefinitionId`: `maintenancePlan` plans the D&D Concentration maintenance
(`DND5E_CONCENTRATION_MAINTENANCE_DEFINITION_ID`) for every active-effect plan the action ends up with. An
explicit `maintenanceDefinitionId` on a result block still overrides the derived one. A Concentration spell
whose action compiles to no maintained plan is not compiled (MANUAL on the Sheet), so a cast never skips the
Concentration it would start. Fly, Heroism, Protection from Energy, Shield of Faith and Hold Person rely on
the attribute alone.

**Repeated saves against the caster's DC.** The repeat-save plans (`repeatingDirectFollowUpSavePlan`,
`repeatingImmediateFollowUpSavePlan`, the recurring save of `supportedRecurringPlan`) pin their DC through one
helper, `pinnedSaveDc`: a fixed DC is stored in the plan's `dnd5e.save-dc` fact, and `SOURCE_SAVE_DC` sets
`castSaveDcFactKey`, so `prepareRecurringActiveEffect` stores the cast's own save DC (`d20.defenseOrDc`, from the
same `resolveSave` path every save-trigger plan uses) under that fact when the active effect is created. The repeat
graph's threshold reads the fact either way. Hold Person and Hold Monster author the SRD repeat save as a
`FOLLOW_UP_SAVE` after their Paralyzed condition, and the condition lasts the `conditionDurationTurns` of its
duration.

A `CONDITION` lead may be several conditions in one result block (Hideous Laughter: Prone and Incapacitated, then
one `FOLLOW_UP_SAVE`): each lead is a `conditionContributions` entry and its own proposal in the OUTCOME graph
(`nodePrefix` and `conditionOrdinal`, as in `timedConditionPlan`), and the plan's
`dnd5e.active-effect-repeat-save-condition-ids` fact is the comma-joined list that the terminal tick removes in
order. A grant lead or an escalation takes a single condition lead only. The follow-up's `repeatTriggers` (advantage
on a damage-triggered repeat) are stored on the plan's lifecycle and read by the damage-save chain below.

**Damage-save reader contract (D167, SPELLS-4.T2m1b2b).** Committed damage owes its damaged holders a chain of
saves: Concentration checks and effect repeat saves, in one canonical order (`compareDamageSaveApplications`),
raised inside the damaging command and answered by the holder's controllers. `planDamageSaveChain` plans the whole
chain (QUALITY-14.T2) and `damagedHitRepeatTrigger` (does this hit meet this effect's trigger) is the only reader of
`repeatTriggers`: one per damaged, undefeated holder effect and hit; an effect the damaging command placed never
repeats against its own damage. `placedByCommand` is that one rule (QUALITY-14.T2e2b2): an effect of either origin kind
whose `sourceOccurrenceId` names one of the command's occurrences, its own or an entry occurrence it made per creature
(an area's children, the root's `targetOccurrenceIds`), was placed by it. Leaving those out rebuilds each holder as the
damage met it, from the room's projection and from the committed rows alike: `planDamageSaveChain` and
`bindEncounterDamageSaveChain` take `commandOccurrenceIds`; the room's roots raise before the command places
anything, so `planNativeLiveConcentration` reads their discovery with no occurrence list (QUALITY-14.T2e2f2), and a
resumed chain reads its sealed context instead (D220). A
damage source opts in on
both sides with the same inputs: the room passes `repeatSaves: { damagerActorId }` to `planNativeLiveConcentration`,
and persistence binds the chain through `bindEncounterDamageSaveChain`, which re-derives it from the committed
rows so a stale or invented chain is rejected by comparison. Sources wired: single-target action, area (damager is
the caster), Cleaving (the cleaving creature), and turn effects with Legendary Actions. A damage source that names its dealer (a turn effect's
origin `sourceActorId`, stored on its execution receipt as `damagerActorId`; a zone's source; a Legendary Action's
owner) stamps `damagerActorId` on its chain application, which overrides the chain-wide damager, so `SOURCE_SIDE`
triggers match it; a source naming nobody falls back to the chain's damager (null: only `ANYONE` matches). SPELLS-33.T4m and later work add triggers or effects by changing these readers, never by adding a
source-specific path. A follow-up save with timing `ON_TRIGGERS_ONLY` (D176, SPELLS-33.T6e2 Vampire Charm) repeats
on its `repeatTriggers` alone: it requires them, a once-only repeated save, and no `repeatRollInfluence` or
`repeatAttemptGate`, and is never a `repeatTiming`. It compiles to the same frozen repeat-save graph, gated on the
adapter fact `dnd5e.active-effect-repeat-save-triggers-only`; the turn tick refuses the attempt (`ATTEMPT_REFUSED`,
no request, only the duration counts down) and the damage hook passes `onTrigger: true` so the attempt is allowed.
Movement (zone contact) damage settles its Concentration saves through `MovementConcentrationSettlement`, a
separate per-step stack, and its damage-taken effect ends as `DAMAGE_END` steps at the contact, before its saves
(QUALITY-14.T2e2d2, D220, see "Movement damage ends"); its effect repeat saves (QUALITY-14.T2c) and massive-damage saves (QUALITY-14.T2d) settle in
the same chain as `REPEAT_SAVE` and `MASSIVE_DAMAGE_SAVE` steps.

**Immediate escalating save (ATTACK-5.T4b).** An immediate `FOLLOW_UP_SAVE` with no damage required before it
(Guardian Naga Spit Poison) and one whose failure applies a condition and then a once-only `TARGET_TURN_END`
save that ends the effect with a second condition (Cockatrice Bite) compile as `ESCALATING_CONDITION`.
`escalatingImmediateSave` checks the structure; `repeatingImmediateFollowUpSavePlan` gives the effect one turn tick
and stores the escalation condition under the same fact as the direct plan, so the repeat-save kernel is shared.

`repeatingDirectFollowUpSavePlan` takes a `CONDITION` or an `APPLY_GRANT` as its lead entry. A grant lead plans
its contribution through `modifierGrantEntryPlan` and marks it `countedByTurnEffects`: the repeat-save kernel
rolls, counts and ends it, so the grant tick planner neither adds its extra tick nor sets a recurrence stage. In
either case the lead applies only on `ON_SAVE_FAIL` (`reachesAuthoredPath`), so an area breath leaves nothing on a
creature that passes. Gold Dragon Weakening Breath is the grant-led case: Strength check, Strength save and
Strength attack disadvantage, ended by the repeated Strength save.

**A repeated save whose failure deals damage (QUALITY-15.T3z).** A once-per-turn `TARGET_TURN_END` repeat save,
ungated, whose failure outcomes are only plain dice damage (Weird, Phantasmal Killer) compiles through
`repeatingDirectFollowUpSavePlan`. The test template is compiled once for every cast level, so admission
(`repeatSaveFailureDamageRows` in `effectActionNestedSave.ts`) checks only the shape; `dnd5eActiveEffectPlans`
then picks the row for the action's `spellCastLevel` (`repeatSaveFailureDamage`) and freezes its dice into the
effect's graph. The persisted active-effect contract is unchanged: the cast level's dice are graph nodes
(`entryDiceDamageNodes`, gated on `repeat-save-test`'s path) and the damage proposal
`proposal-on_save_fail` is a `sourceEntryBindings` entry bound to the authored damage row. At the holder's turn
end, `settleRepeatedSave` (`effectActionRepeatSaveEvidence.ts`) yields `DAMAGE` applications for a failed save
from that proposal through the shared `testApplications`, and
the effect holds; a made save ends it as before. The turn-effect batch schema and
`persistEncounterTurnEffects` accept an application whose source is the frozen node or a bound proposal. A
repeat save may roll failure damage or propose GM rulings, never both, and never behind a gate.

**Ability-scoped and fractional grants (SPELLS-19.T3b).** `ATTACK_ROLL` may name an `ability`; a grant naming one
covers only attacks made with it. A Character folds it through `dnd5eAttackRollContributors` (the action's
`attackAbility`); a Creature reads `creatureAttackAbility` (the first damage outcome's `ABILITY_BONUS`). Plain
`SAVING_THROW_MODIFIER` advantage and disadvantage naming an ability join every save row of that ability for a
Creature holder (`withCreatureActiveGrantSaves`). `SPEED` takes a `MULTIPLY` fraction payload (`n/d`), optionally
for one speed: `speedAfterFractions` multiplies the fractions and rounds down once (D94) after bonuses, for both
the Creature (`withActiveGrantSpeeds`) and Character (`characterMovementAndSenses`) folds.

**Chosen end (D101, SPELLS-5.11).** The caster ends their own Concentration at any time with no action
and no check. A Character uses the Sheet command `END_CONCENTRATION`: in a live table the room runs it
(`endChosenConcentration` in `packages/encounter-persistence`, a `CONCENTRATION_END` child receipt with
reason `CHOSEN`, keyed on the command id, plus a chat line); otherwise Convex ends the grants a finished
Run carried (`endCarriedConcentrationOutsideRuns`, beside the room's two ends in
`packages/encounter-persistence/src/concentrationChosenEnd.ts`; Convex only reads which Characters an
ACTIVE Run holds; the grants are found through the `by_concentrationCaster` index). When a holder of the caster's carried grant is in an ACTIVE Run, the web
asks `characters.sheetLive.concentrationRoomRoute` and sends the command to Convex (the caster's own
and every outside holder; a holder an ACTIVE Run holds is skipped) and then through the room under the
same command id, even though the caster is not held; the room authorizes the caller, runs
`endOutsideCasterConcentration`, ends the held holders' grants at once, records the caster and writes the
GM-only history entry `CONCENTRATION_DROPPED_OUTSIDE`; the checkpoint stays the safety net. A Creature
or custom actor uses Encounter `UPDATE_ACTOR { endConcentration: true }` (GM only). The Sheet reads
`overview.concentrations` (caster and GM only; label null for a hidden source), one row per Concentration:
a live table lists a row per held maintained state with its `stateId` (`readActorConcentrations`, grouped by
`maintainedEffectStateId`), while carried grants and Sheet summons list at most one row with a null `stateId`.
SPELLS-12.3: `END_CONCENTRATION` takes an optional `stateId`; the room ends only that state's grants
(`endChosenConcentration`), and a command with no `stateId` while more than one is held is refused. Convex,
which holds no live states, refuses a `stateId`. The Encounter actor projection carries the single
`concentration` listing for the actor's controllers and the GM.

**Concentration.** The damage-check graph and the `rule-maintenance` definition are published System
content shared by spells and features. A completed action stages one receipt-only child occurrence per
damage source against a maintained state, with the DC from that source's total damage. Assisted mode
pauses on the first child; only the GM or the holder's controller settles it. A Creature or custom actor holder makes the same check (SPELLS-9.2): `dnd5eConcentrationHolderSaves` reads its save rows from the Run actor's derived facts (ability modifier, the Creature's authored save proficiency bonus from the pinned `saveProficiencyBonuses` rule fact, and condition contributors), its pinned `targetCharacter` evidence is null, and a GM-controlled holder rolls under the GM's roll preference. Movement
damage, turn effects and Cleaving use the same coordinators (`encounterConcentration*`,
`encounterCleaving*`); the room modules are `nativeEncounterConcentration`, `nativeEncounterCleaving` and
`nativeEncounterMovementConcentration`.
A holder that is defeated or can't act after the commit's mechanics (`encounterActorCannotAct`: the
System actor-action capability, not Speed) loses Concentration with no check (D95). The planner returns
`concentrationEnds`; persistence re-derives each reason (`concentrationEnd.ts`), applies the lost-check
cleanup and writes a `CONCENTRATION_END` child receipt, which undo treats as lost Concentration.
Direct actions, turn effects, Cleaving, movement, GM actor edits and Sheet edits end it today. An edit's end (`endConcentrationAfterEdit`) is a child receipt of the edit's command id, and a Sheet edit shares its stream-version increment with the cleanup.
A movement contact that defeats or incapacitates the holder (a damaging spatial effect or condition, or a
movement reaction) ends it in `prepareEncounterMovementConcentration` before any check is planned, so the
cumulative projection rolls no check for that holder and later contacts observe the lost slot. The end
rides on the contact execution as `concentrationEnd` (one per contact, beside `concentrationChecks`),
settles as a `CONCENTRATION_END` movement settlement and persists through
`persistLiveMovementConcentrationEnd`, which re-derives the reason (`encounterConcentrationEndReason`,
shared with the direct planner). Known limit: a spatial effect that incapacitates only through a non-condition
active effect, and a reaction that affects a creature other than the batch target, are not detected.
A zone a mid-move Concentration loss removes (a failed check or an end; the cleanup's `removedZoneIds`) makes no
later contact on that move (current, QUALITY-14.T2e2d1, D220). `prepareEncounterMovementConcentration`'s
`adoptCleanup` drops the zone's candidates from the frozen remainder and closes up the ordinals after it
(`completedSpatialExecutions.length + index`, the evaluator's own numbering), so the recomputed
`spatialCurrentnessChecksum` and each candidate's currentness agree; the room's spatial scope
(`nativeSpatialStepCallbacks`) stops listing the zone for the rest of the move, and persistence, which loads only
executed contacts' originals, never reads it after the `CONCENTRATION` step deleted it.

**Movement and reactions.** Contacts form one frozen path timeline ordered by distance
(`encounterMovementPath`); spatial effects resolve before reaction candidates at the same distance, and a
typed stop closes newly invalid reactions. A reaction decision uses one Encounter-owned occurrence whose
sealed context is `CHOICE`, then the reaction runs as a child action (D219). Decline consumes nothing; use consumes the reaction
allowance and any authored cost only after the action completes. Assisted mode never uses a reaction on
anyone's behalf (`CONTROLLER_CHOICE`). The reusable `evidence.bounded-choice-index` operation records
only a numeric selection; the application holds the issued option identities. Hostile Passage contacts
(Overrun, Tumble) are ordered with spatial contacts and reactions
(`encounterMovementPassage*`). Reaction policy, eligibility and perception are System policy over
authoritative actor and Scene facts.

**Movement passage (current, SPELLS-33.T6k1).** What a mover may pass is authored data: a `MOVEMENT_PASSAGE`
`ADD_OPTION` modifier grant (`creatures`: `NONE`, `LARGER_THAN_SELF` or `ANY`; `mayEndInCreature`;
`blockingBarriers`; `costMultiplier`). A Character's grants come from its rule policy; a Creature's feature grants
fold through the same grant fold with holder kind `CREATURE` (`foldDnd5eCreatureFeatureGrants`) into
`ruleFacts.modifiers` on its snapshot, and a Character in a creature form moves with the form's.
`encounterActorMovementPassage` combines the grants as one union (widest relation, highest multiplier).
A hostile footprint the passage admits is crossed without a contest; one it does not admits only an
offered contest (Overrun, Tumble), and with none the move is refused `MOVEMENT_BLOCKED`, like ending inside.
The room prices each passed creature's footprint as a token-anchored zone at the passage multiplier, so
D154's highest-of terrain, zones and passage applies. A passage through blocking barriers is checked by
the server from the same prepared targets, and the room's Scene read model marks the token
`passesBlockingBarriers` from the same resolved passage (`roomSceneVision`) so the client's drag
validation (`sceneTokenMovementIndex`) cannot drift from it. A movement-blocking zone (D227) is not a Scene
barrier: no passage grant admits it, and only a teleport passes it.

**Spell school immunity and checks against the holder (current, SPELLS-33.T6m1).** Two authored `ADD_OPTION`
modifier grants. `SPELL_SCHOOL_IMMUNITY` (`magicSchoolId`) folds into `spellSchoolImmunityIds`, a required
field of the folded target protection: a Character's from its rule policy (`characterDefenses`), a Creature's
from its feature grants and its active effects (`withCreatureActiveGrantProtection`). A Character's spell
cast carries the school of each spell it can cast (`CharacterSpellCastActions.magicSchoolIdBySpellId`), and
`encounterSpellSchoolImmunity` compares it with the target's. An area action leaves an immune creature out
with the creature-type exclusions (caught, no save, "was unaffected" in the GM's line); the other creatures
resolve. One target or a list of chosen creatures that includes an immune one is refused, like a source
immunity. A Creature's spell actions carry no school and are not gated. `CHECKS_AGAINST_HOLDER` (`skillId`)
folds into a Creature's feature modifiers and lists beneficially on the holder; it implies disadvantage on
the named skill's checks made against the holder, and is not enforced, since a check has no subject. The
Gynosphinx and Androsphinx Inscrutable and Mind Blank's divination clause are authored with them.

**Innate conditions and Magic Weapons (current, SPELLS-33.T4de).** A global `CONDITION` `ADD_OPTION`
(`conditionTypeId`) is a condition the holder always has: authored on a Creature feature (Invisible
Stalker's Invisibility) or any grant owner, beneficial on the holder's grant listing. `innateConditionIds`
folds the holder's features and active grants into `MovementTarget.innateConditionIds`; `state.conditions`
keeps only the conditions applied to it, so nothing removes or restores an innate one (there is no GM
command that removes a Creature's conditions). Every rule that reads what a condition does reads
`heldConditionIds(target)` (persisted plus innate): condition mechanics and perception, the action economy,
the target's condition ids in the action mechanics, holder defense (`canAct`), the occupant save auras and
the turn-effect perception. Reads deliberately left on the persisted `state.conditions` are state
transitions and baselines: the condition and flee sources in `encounterConditionMechanics`, the effect-plan
baseline in `encounterActionEffects`, and the before/after states, checksums and expected-state checks of
movement, turn effects and spatial execution. The Creature projection appends one `{conditionTypeId,
innate: true}` row per innate condition to `conditions`, so the GM and players see it (labelled by the
session reads, "(innate)" on the token) and the player `unseenReason` treats it like an applied one.
Magic Weapons is an `ATTACK_TRAIT` `ENABLE` grant (`trait: MAGICAL`): `dnd5eGrantedAttackTraits` is the one
reader, over a Character's folded modifiers and a Creature's feature modifiers alike, so a Creature's
attack is magical when it is a spell attack or an applicable grant says so. Both kinds are gone from the
closed rules.

**Creature passive save grants (current, SPELLS-33.T3a2).** A Creature feature's condition-scoped
`SAVING_THROW_MODIFIER` advantage or disadvantage grant is authored with the Character option and accepted by the
same feature-grant fold into `ruleFacts.modifiers`. The Encounter target build passes them to
`withCreatureActiveGrantSaves`, which adds each as a contributor, sourced from its feature, to the
condition-scoped save rows beside the active-effect ones. A `SKILL_MODIFIER` grant folds the same way, but
no Creature check reads roll modes yet.

**Combat Perception.** `encounterCombatPerception` is a pure resolver over pinned sense capabilities
(`pinnedSenseDefinitions` on the Character mechanics projection, `senseDefinitionId` identity), Scene
illumination and obscurement, line of effect, and typed active-effect contributions. Unknown definitions
fail closed to Manual/Judgment. Fog and viewer projection are never mechanics inputs.

The perception vocabulary and data shapes (channels, access grades, illumination, obscurement, capability and
contribution types) live in `packages/shared/src/domains/vtt/combatPerception.ts` because Scene, schema and
runtime share them. The resolution rules are D&D policy in `systems/dnd5e/combatPerception.ts`, reached through
`combatPerceptionCapabilityRegistry.require(gameSystemId).resolveCombatPerceptionWithContributions(...)`
(adapter interface in `combatPerceptionCapabilityRegistry.ts`, installed in `platformPolicyModules.ts` on the
generic System capability registry), which fails closed on a System
that provides no perception policy. The Rules Kernel holds no perception rules (ADR 0039 decision 5, RULES-2.T10).

Illumination levels (current, RULES-2.T9d): the illumination codes (`BRIGHT`, `DIM`, `ORDINARY_DARKNESS`,
`MAGICAL_DARKNESS`) stay a shared enum that Scenes store, but what each means is System data. The adapter's
`illuminationLevels` lists the System's levels brightest first, each with its `label`, `renderClass`
(`LIT`, `DIM` or `DARK`) and `suppressesLight`. A level's rank is its position, and rank 0 is bright light
(D193): `resolveSceneLightAt` reports bright light and sunlight (bright light in a daylit Scene, D189) by rank,
never by render class, which only draws the level. The shared resolvers take the levels as a parameter, since
`shared` does not import `rules-runtime`: `resolveSceneIlluminationAt` darkens by list order, lets a light's bright
and dim radii shed the `BRIGHT` and `DIM` levels they are named for (ranked and drawn as the System defines them),
and lets a light-suppressing ambient or zone override lights;
`requireSceneIlluminationLevel` fails closed on a code the System does not define. The Worker's holder light,
the web renderer's overlays, darkness outlines, token concealment, sense effects and lighting labels read the
levels from the Campaign's System (`combatPerceptionCapabilityRegistry.require(gameSystemId)`), never a code.
The web reveals a token in darkness through sight only when the System ranks that darkness at or below the
sense's access level, as the rules engine's access rank does.
`systemVocabularyBoundary.test.ts` rejects an illumination code comparison outside `rules-runtime/src/systems/`.

Token light (current, SPELLS-33.T6j): a Creature's passive Feature that authors a MANIFEST OBJECT `light`
(the same SOURCE light shape equipment torches and lanterns and the Light and Continual Flame spells author)
sheds that light from its token. `actorEmittedLight` reads it from the actor snapshot (and held object
manifestations from its active effects, above); nothing stores it on the
Scene. The Worker composes it onto bound tokens (`withSceneTokenLights`) for the Scene perception capture,
movement reactions and the room's vision display, and `resolveSceneIlluminationAt` treats each token light
as a point light at the token, radii measured from its footprint edge, for both perception (D108) and the
renderer. Activated item and spell lights are not consumed yet.

Zone light (current, QUALITY-15.T3v4): a ZONE manifest's `light` (bright, then dim for `dimAdditional` more)
compiles onto `CompiledActionZonePlacement.light` and is written, in its authored lengths, only on the zone's
own placement record (`spatialRuleEffectPlacementDtoSchema.light`); its bands, layers and halo carry none.
Nothing stores it on the Scene. `placedZoneLights` (`rules-runtime/src/actorLight.ts`) composes each placed
zone's light at runtime as a `SceneZoneLight` (its current area, radii in Scene coordinates), and
`resolveEncounterActorPairPerception` adds them to the Scene it perceives, so attack, point-sight, turn-effect
and movement-reaction perception all see it. `resolveSceneIlluminationAt` lights a point from the zone's
nearest point (`nearestZoneLightSource`), so the whole area is its own source, with the same radii rule
and barrier check as point lights. Transitional: the web renderer, the room's vision display and the holder
light read by Sunlight Sensitivity (`apps/session-worker/src/nativeHolderLight.ts`) do not read zone light yet,
and a zone that needs lighting sheds its light before it is lit.

Attack-roll perception (current, D100): the room's `RESOLVE_ACTION` passes an optional
`loadAttackPerception` to `prepareEncounterActionMechanics`
(`packages/rules-runtime/src/encounterAttackPerception.ts`). For attack rolls it resolves requirement SEE both
ways (`SEES | UNSEEN`): a target that can't see the attacker gives advantage, an attacker that can't
see the target gets disadvantage, and Dodge's disadvantage is dropped only when the dodger definitively can't
see the attacker. Inputs are the ordinary-sight baseline, pinned senses, active effects, pinned condition
definitions (Invisible suppresses VISUAL emission unless a perceives-invisible sense such as truesight
bypasses it; Blinded suppresses VISUAL sensing) and, with a Scene whose id and version match the action's
lock, tokens, grid, lighting, darkness, barriers and spatial effects; without a Scene the environment is
neutral (bright, unobscured, line of effect). A Creature observer's senses are its structured stat-block
senses (D111), carried on the perception actor as `perceptionSenses` like a Character's. A Character's
`perceptionSenses` are its effective policy senses, so a sense its Active Effects grant (the Darkvision or
See Invisibility spell) perceives as its own features do (SPELLS-4.T2a4); a Creature's sense grants are not
folded yet. `createActorSensePinner` (`actorSenses.ts`) pins and validates them once per sense definition for the Worker and both movement perception paths. Not wired: Convex action preparation, Disarm,
opportunity attacks (movement-owned; movement reaction perception also omits condition contributions).

Believed vs true attack mode (current, D100): `encounterAttackBelief.ts` derives the roller's _believed_
contributors. These come from the attacker's own facts only, on the neutral environment
(`resolveEncounterBelievedAttackPerception`), with the true sight contributors swapped for the believed ones.
The pending action context stores the belief, and players' prompts show it; the GM sees the true mode. At
commit, a sight-governed d20 settles in the true mode whatever mode was chosen. `reconcileEncounterD20Faces`
cancels a die, changes which die is kept, or adds one: the app rolls it for an app roll, and the action
re-pends with `heldD20` for entered dice. The evidence's `modeAdjustment` carries the dice and the captions.
The card's `D20_MODE_ADJUSTED` rule check shows the generic player caption on the table, and the GM's history
copy shows the specific reason.

## Target and open scope

These are not current behavior:

- Phase 8.3 "Player play parity" ([ADR 0034](../adr/0034-player-control-rules-assistance-and-roll-prompts.md)) is no longer a
  target for the rules in this guide. Spell casting, area targeting, death saves and non-movement reactions (`reactionTrigger`, [ADR 0038](../adr/0038-rules-authored-from-core-options.md)) are current and described above; the
  rules gaps the RUL-9 audit listed (grapple, conditions) are a 2026-10-01 snapshot in
  the RUL-9 audit, not a current list.
- Opposed-test, dice-pool and result-band, and level-less-track Kernel fixtures are conformance work, not
  current Kernel capabilities.
- Acceptance status of the room and Convex flows is tracked in the
  [Phase 8.2 acceptance ledger](../roadmap/08-2-convex-cutover-acceptance.md), not in this guide.

## Architect escalation

The architect owns product behavior, public and persisted contracts, security, concurrency, load-bearing
ownership and frozen acceptance. Implementers decide ordinary internal details. The complete routing rule
is in the repository root `AGENTS.md`.

**Critical hit rules (SPELLS-31.T5d, D158).** Two modifier domains change an attack's critical hits: `CRITICAL_HIT_THRESHOLD` (`CAP_VALUE`, the lowest natural d20 that crits, default 20, lowest source wins) and `CRITICAL_EXTRA_DICE` (`BONUS`, extra rolls of the attack's own damage die, so a crit rolls `2n + k`). Both carry an `attackDomain`; Improved and Superior Critical grant the first for melee, ranged and unarmed attacks, Brutal Critical grants the second for melee at Barbarian levels 9, 13 and 17. A Character reads accepted grants (`dnd5eAttackCriticalRules`), a Creature reads its held effects (`activeAttackCriticalRules`); Encounter prep passes the result as the `attackCriticalRules` source fact. The attack test operation (contract version 4) takes a required `criticalThreshold`, and commit-time verification checks it against the evidence fact. A roll at or above it is `ON_CRIT` whatever the target's AC; a natural 1 always misses. Added damage dice (D156) still only double.

**Damage die rerolls (SPELLS-31.T5e).** A third modifier domain, `DAMAGE_DIE_REROLL` (`SET_VALUE`, `attackDomain`, payload `amount`), names the highest face an attack's own hit damage dice roll once more (Great Weapon Fighting: 2, melee, restricted to a two-handed grip). It is authored data, so a homebrew variant is another amount, not a code path. `attackCriticalRules` carries it as the optional `damageRerollAtOrBelow` (the highest amount wins); Encounter prep passes it in the same source fact and the compiler emits `dnd5e.damage-die-reroll`. For the attack's ON_HIT or ON_CRIT hit damage, `rolledDiceNodes` then adds per die a `number.at-or-below-threshold` check, a second dice evidence node enabled by that check and a `number.select` that keeps the new roll, so the reroll is automatic, never a choice, and the original and the new die are both in the trace and on the roll card. Added dice (D156), authored ON_CRIT riders and save damage keep their dice. Empowered Spell is not built on this domain (a cast-time choice with a resource cost).
