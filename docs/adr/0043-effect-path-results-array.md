# ADR 0043: Every effect path holds its results in one array

- **Status:** accepted (RULES-4, D242). Slice 4a shipped the shape, the conversion and the migration; slice 4b shipped the merge and the repeated-path validator. Amended by RULES-9.5 (D245): a fifth kind, `FAILED_BY_TIERS`, replaces the failure margin rider of a direct save, and RULES-9 gives a follow-up save's failure the same rows, which removes the rider everywhere
- **Date:** 2026-12-29
- **Scope:** `packages/schema/src/effects/path.ts`, `packages/shared/src/domains/effects/{authored,maps,compilers}`, the readers listed under "Readers", the SRD corpus in `packages/source-data`, stored authored records in local development data
- **Verification:** `srdEffectCompile.golden.txt` (only the ten records with a repeat offer move); the path contract tests; `apps/apis/convex/content/pathResultsConversion.test.ts`, `pathResultsMigration.test.ts` and `pathResultsMigrationRuns.test.ts`

## Context

An effect path holds its results under a different property for each `selectionKind`: `resultBlock` (FIXED), `options` (CHOICE), `rows` (ROLL_TABLE) and `rows` again with another item type (HIT_POINT_TIERS). Each option, row and tier holds exactly one `resultBlock`.

A result block owns one duration, one lifecycle, one gate and one maintenance definition. Because a path, option, row or tier holds one block, a rule whose results end at different times, or whose results are gated differently, needs a second path with the same path code (Guiding Bolt, the Ankheg Bite). 71 of the 83 repeated path codes in the SRD corpus differ in nothing but their results (effect audit, section E), and the corpus is inconsistent about it.

The shared compiler already flattens every block into compiled entries keyed by block id (`compileResultBlock`), so the authored nesting is a data-shape question, not an engine one.

## Decision

1. **One property.** Every path has `results`, an ordered array. `resultBlock`, `options` and `rows` are removed; nothing reads the old names afterwards (pre-launch: no compatibility reader).
2. **`selectionKind` says what an entry is and how the entries play.**

   | `selectionKind`   | entry type            | play                                         |
   | ----------------- | --------------------- | -------------------------------------------- |
   | `FIXED`           | `ResultBlock`         | every block applies, in `order`              |
   | `CHOICE`          | `PathChoiceOption`    | the user picks one option                    |
   | `ROLL_TABLE`      | `PathRollTableRow`    | the die picks one row                        |
   | `HIT_POINT_TIERS` | `PathHitPointTierRow` | the lowest satisfied tier is picked          |
   | `FAILED_BY_TIERS` | `PathFailedByTierRow` | the highest row the save failed by is picked |

   `FAILED_BY_TIERS` (RULES-9.5) is legal only on the `ON_SAVE_FAIL` path of a saving throw. Its rows are replace-only: exactly one applies, so a row restates what it shares with the one below it, and there is no per-row "also" switch. A row at `failedBy: 1` is required, so every failed save has a result, and no two rows share a margin. A creature that fails automatically has no total that fell short, so it takes the row at 1.

3. **The five entry definitions stay separate types.** They share `id` and `order` and nothing else by inheritance.
4. **A picked entry holds `resultBlocks`**, an ordered array in which every block applies. A roll-table row with `resolutionKind: 'REPEAT_TABLE'` holds `repeat` and no blocks, as today.
5. **`ResultBlock` gains `order`** (int) so it can be a list element. Blocks apply sorted by `order`, and blocks of equal `order` in list position; nothing requires the numbers to be unique or without gaps. An author never fills it in: list position numbers it. Its other fields do not change: `resultKind`, `duration`, `lifecycle`, `gate`, `suppressedByDamageTypeIds`, `maintenanceDefinitionId` and `outcomes` stay per block. (RULES-9 removed `failureMarginRider` from the block and from the `FOLLOW_UP_SAVE` outcome.)
6. **One resolver.** The shared compiler turns a path into a plain list of `(entry metadata, result block)` pairs in one function, and one apply path compiles each pair. No other reader switches on `selectionKind` to reach a block.
7. **The schema is a union on `selectionKind`** (`z.union`; ROLL_TABLE has one member per `rollTableKind`), with one entry schema per kind.
8. **Validators.**
   - Two `FIXED` paths of one effect that are equal in every path-level field (`pathCode`, `originKind`, `restrictions`, `usage`, `rangeOverride`, `targetingOverride`, `chosenItem`) are refused: they are one path with several blocks. Two paths are one path only when the same `REPEAT_SOURCE_PATH` offers also name both in `pathIds`: a path an offer names is separately addressable, and a carrier path equal at path level to the path its own offer names stays separate, because merged into it the carrier would be repeated and grant the offer again (Heat Metal and Vampiric Touch, the 4b proofs). `groupType` is not compared: nothing reads it on a `FIXED` path. The rule is one function, `repeatedFixedPaths` (`packages/shared/src/domains/effects/compilers/repeatedPaths.ts`), which the validator and the stored-data merge both call. The validator sits on the authored DTO schemas, so it refuses on Activate and on import, on the later path (`paths[n]`); a draft is stored as free JSON and still saves and opens with repeated paths. Shipped in slice 4b with no exception list: 77 SRD effects were merged.
   - `FAILED_BY_TIERS` rows follow the three rules under decision 2.
   - A `REDUCED_TO_ZERO_BY` gate names a damage outcome of any block of the same resolved list.
9. **No reader but the resolver branches on `selectionKind` to apply outcomes.** Authoring and display code may branch to show the choice.
10. **Two slices.** 4a converts the shape with one block per list and a byte-identical SRD compile golden. 4b merges repeated paths: the same compile kind and the same play (dice, damage instances, save, conditions, durations, targets, order of application); only ids and order numbers of merged entries may differ, and nothing may become refused. The merged path is the first of its group and keeps its id and order; it takes every block in the order the paths held them, renumbered from 1; the later paths are removed, and a repeat offer that named one names the kept path. Stored content is merged by the same `convertPathResults` the 4a migration runs, so `content/pathResultsMigration:run` carries the merge to every store it converts and a second run converts nothing. A stored compilation is converted in place, not recompiled: its compiled entries keep the `pathGroupId`, `pathOrder` and `entryOrder` of the compile they were made from, which run the same, until the version is next published. The compiler version does not change, because the compiler did not.

### Shape

```ts
type ResultBlockAuthored = {
  id: string
  order: number
  resultKind: 'SINGLE' | 'SEQUENCE'
  // maintenanceDefinitionId, duration, lifecycle, gate,
  // suppressedByDamageTypeIds: unchanged
  outcomes: OutcomeAuthored[]
}

type PathChoiceOptionAuthored = PathEntryWithMetadata & {
  initiatorCheckInfluence?: string
  requiresOptionalRule?: { definitionId: string }
  resultBlocks: ResultBlockAuthored[]
}

type PathHitPointTierRowAuthored = PathEntryBase & {
  atMost: number
  resultBlocks: ResultBlockAuthored[]
}

type PathFailedByTierRowAuthored = PathEntryBase & {
  failedBy: number
  resultBlocks: ResultBlockAuthored[]
}

type PathRollTableRowAuthored = PathEntryBase & {
  rollRange?: [number, number]
  rollValue?: number
} & (
    | { resolutionKind: 'RESULT'; resultBlocks: ResultBlockAuthored[] }
    | {
        resolutionKind: 'REPEAT_TABLE'
        repeat: { count: number; rerollValues: (PathEntryBase & { value: number })[] }
      }
  )

type EffectPathAuthored = EffectPathBaseAuthored &
  (
    | { selectionKind: 'FIXED'; results: ResultBlockAuthored[] }
    | { selectionKind: 'CHOICE'; results: PathChoiceOptionAuthored[] }
    | {
        selectionKind: 'ROLL_TABLE'
        dieConfig: string
        rollTableKind: PathRollTableKind
        results: PathRollTableRowAuthored[]
      }
    | { selectionKind: 'HIT_POINT_TIERS'; results: PathHitPointTierRowAuthored[] }
    | { selectionKind: 'FAILED_BY_TIERS'; results: PathFailedByTierRowAuthored[] }
  )
```

`PathEntryBase` (`id`, `order`), `PathEntryWithMetadata` and `EffectPathBaseAuthored` do not change.

### Compiled output

The compiled entry shape does not change. For the first block of a list the compiler emits what it emits today. A later block of the same list takes `entryOrder` after the blocks before it, so entries of one path never share an order. `pathGroupId` stays the path id and `resultBlockId` the block id.

One exception: a `REPEAT_SOURCE_PATH` offer stores the authored Effect it repeats (`packages/schema/src/effects/storedEffectOffer.ts`, written by `compileEffect`), and that Effect takes the new path shape. The offer is recompiled at play time, so the copy has to be authored data. The graph checksums in `srdEffectCompile.golden.txt` cover the embedded Effect, so in 4a the lines of the ten SRD records with such an offer move and no other line does.

## Consequences

- An author writes one On Hit path with several linked results; RULES-5 and RULES-6 then make more of those shapes run. This ADR adds no capability by itself: an action whose plan builder needs one block still refuses two.
- `results` means "all apply" under FIXED and "one is picked" under the other four kinds. The type system forces narrowing before a block field is read; the resolver is the one place that narrows.
- Repeated path codes remain legal where a path-level field differs (a restriction, a range or targeting override, a chosen item).
- `REPEAT_SOURCE_PATH` offers stay path-granular (`pathIds`). Two blocks that a repeat offer must tell apart stay on separate paths, which the validator allows when a path-level field differs or when the repeat offers that name them differ.

## Readers

Contracts: `packages/schema/src/effects/path.ts`, `effect.ts`; `packages/shared/src/domains/effects/authored/path.ts`. Node map: `maps/path.ts`. Compiler: `compilers/effect.ts`. Builders: `dnd5eEquipmentBuilders.ts`, `packages/source-data/scripts/generateCreatureAttackDamage.ts`. Rules runtime: `encounterGrantedActions.ts`, `encounterEnvironmentalZone.ts`, `encounterForcedMovementCollision.ts`, `spellSummonFormCreature.ts`. Authoring: `nodeRuntime/authoredSourceFacts.ts`. Web: `forms/rendering/authoringNodeDefaults.ts`, `authoringNodeDefaultRegistry.ts`, `forms/guided/guidedSimpleEffect.mapping.ts`, `guidedSimpleEffect.rehydrate.ts`, `domains/spells/pages/SpellDetail.model.ts`, `domains/authoredRouteStory.fixtures.ts`.

## Stored data

Staging holds authored records and is never reset, so 4a carries a migration: `content/pathResultsMigration:run` (`apps/apis/convex/content/pathResultsMigration.ts`). There is no parse-time upcast: the content snapshot reader and the version reader compare stored bytes with their checksum, which a transforming parse breaks.

**Where the former shape is stored.** Either as a whole authored document (versions, drafts, reusable definitions, the Creature snapshot of a Blueprint or of a carried Creature form) or as the authored Effect embedded in a repeat offer (a version's compilation, an active effect's definition, retained item rules). The second kind exists only because the offer embeds authored data, which is why a change to the authored path shape reaches play-state tables at all.

**One conversion function** (`convertPathResults` in `content/pathResultsConversion.ts`) converts a value in every store; it walks by key, keeps an unfinished path as far as it goes, and changes nothing the second time. `scripts/convertEffectPathResults.mjs` did the same for the SRD source. Both are deleted once staging has migrated, like other finished migrations.

**Failure margin riders (RULES-9.5)** ride in the same conversion, in the same maintenance window. A `FIXED` path with a block that carries a rider becomes `FAILED_BY_TIERS`: a row at 1 with the blocks as they were, and a row at the rider's margin that restates them with the rider's conditions. The restated copy gets ids derived from the originals, and a mention of one inside it follows. Conditions with end triggers of their own get a block of their own, so they still end alone.

**Failed By rows of a follow-up save (RULES-9).** The failure of an immediate, one-time `FOLLOW_UP_SAVE` may be `{ kind: 'FAILED_BY_TIERS', results }`. A row extends the same base as a direct save's (`FailedByRowAuthored`) and follows the same three rules, but holds what a follow-up failure holds (outcomes, not blocks): a nested save has one result with no duration or lifecycle of its own. So a condition in that failure states its own `duration` and may state its own `endTriggers`, which is what lets a sleeper wake and stay poisoned. That field is refused everywhere a block's lifecycle already does the job.

The same conversion moves stored riders of a follow-up save. The block's duration goes to each condition of both rows (`TURN` becomes `ROUND`, the same turns counted for a condition), and the rider's events and link go to its own conditions. Where the block had no duration, nothing ever held the conditions, so they stay untimed and the unread events and link go. A rider on a later save was never read and is dropped.

**The runner** is one action and one batch mutation of its own. It reads every store first and writes nothing; it writes only when that pass refused no row, and `dryRun` stops after the reading pass. Its report gives, per store, the rows already current, converted and unconverted, and every refused row by table, id and reason. A second run converts nothing, and a run that stopped part-way is resumed by running it again: published versions are converted last, so a pin or a draft can still be matched to the version it was taken from.

Every stored column that can hold free JSON is classified in `pathResultColumns`, and a test walks the Convex schema and fails when a column is missing from it. A column is one of:

- **Converted.** User-owned `authoredVersions` with their compilation, source facts, catalogue and spell-class rows; `authoredDrafts`; user-owned `reusableDefinitions` and their drafts; `encounterBlueprints` (Creature snapshots and their pinned equipment compilations); retained item rules on `characterInventoryItems`, `characterDrafts` and `campaignPartyItems`; `characterActiveRuleEffects` with a carried Creature form, since a Character's effect outlives its Encounter; `encounterRuns.stateJson` of a finished Run.
- **Left to the seed.** Canonical (SRD) versions and definitions: the seed replaces them, and a canonical version's id is derived from its checksum.
- **Counted.** Run-scoped rows that only the commands of an unfinished Run parse (actor snapshots, spell pins, pending snapshot parts, Run-scoped effects, maintained effect states) and the derived `characterSheetSections`, which the Sheet store rewrites. With every Run finished nothing reads them in the former shape; the report counts them and they do not block.
- **Scanned.** Stores that hold no effect path (Systems, Campaign events, Campaign Character state, finished actor state, projection facts, Blueprint update receipts, import stages and results). A row that does hold one is refused, so a wrong classification stops the run instead of skipping data. Nothing in the app clears such a row: it means this list is wrong and the conversion has to be extended.
- **Not read.** Receipt ledgers: only the commands of an unfinished Run parse a receipt.

**Refusals a person clears in the app:** a Run that is not `COMPLETED` (its GM ends the Encounter); a `campaignLiveAuthorities` row (the table is closed and its final checkpoint awaited); an import job that is not settled (its owner finishes or cancels it). The runner checks these itself and names each row. It deletes nothing.

**Identity.** A converted version is rewritten in place: it keeps its row, `versionId`, `version` and creation time (the item's shown "last changed" time), and only its checksum changes, because a shape migration is not a publication. A draft's `basePublishedChecksum` follows its root only when it matched before, so a draft that could be published still can, and a draft that was behind stays behind. A pin that named a stored version at its stored checksum takes that version's converted identity: the same id for a user-owned version, and for a canonical one the id the seed derives from the converted document. So a pin that was current is current after the seed, unless the SRD record itself changed since the last seed, in which case it is outdated, which is true. A pin that was already behind matches no stored version, keeps its identity and stays behind; its payload is converted all the same.

**Portable content files.** Exports write `artificer-content` version 2. Importing a version 1 file is refused with a message that tells the person to export the item again; there is no version 1 import path.

**Deploy order, inside one maintenance window:**

1. Close live tables and end running Encounters; take a snapshot export of the deployment.
2. Deploy Convex. The path change alters no stored validator, but the casting-time conversion that rides in the same run narrows two typed columns ([ADR 0044](0044-spell-casting-time-stated-once.md)), so this is the transitional deploy of the release runbook (`schemaValidation: false`), and the normal deploy follows step 5: since RULES-10 it also needs every stored root's source facts re-derived, because the facts of version 8 held tables the current schema no longer has. The dry run needs this code deployed.
3. Run `content/pathResultsMigration:run` with `dryRun: true`. Clear what it refuses, or roll back.
4. Run it with `dryRun: false`, then again: the second report converts nothing. Then remove the canonical definitions the corpus no longer holds with `content/retiredDefinitions:run`, after the owner confirms its list: the seed refuses to run over them. It follows the conversion, which takes their ids out of user content.
5. Run the SRD seed. Then run `content/sourceMigrations:backfillAuthoringSources`, which re-derives the source facts of every stored root (the Authoring resolver rejects facts of a superseded `AUTHORED_SOURCE_FACTS_VERSION`, and the seed refreshes only canonical ones).
6. Run `contentSnapshots/migrations:rebuild`; deploy the Session Worker; run the SRD audit.

The migration runs before the seed: after the seed, a pin on canonical content can no longer be matched to the version it was taken from and would read as outdated.

Between the deploy and the end of the runner the new code does not read former-shape records: an authored item shows as invalid, a read that parses one fails, content snapshot builds wait and retry, and play cannot start. Nothing is written wrongly in that gap, but the app is not usable, so it stays inside the window.

The [release runbook](../runbooks/phase-8-2-release.md#effect-shape-promotion-once-after-m952) holds the exact commands, and `releaseOrder.test.ts` runs them over a recorded store.

**Rollback.** Before step 4, redeploying the previous Convex code is safe: nothing stored has changed. After step 4 it is not: the previous code cannot read the new shape, and there is no reverse conversion. Going back then means restoring the snapshot export from step 1.

**Later authored changes should be additive** (RULES-5 to RULES-8): a new optional field or a new union member that rows stored before it still parse, so this migration is not repeated. RULES-8 follows it: an effect's `activation` becomes optional and is not removed; a stored casting effect that states one stays valid; homebrew whose stated activation disagrees with its casting time is reported by the RULES-8 migration, not refused on read; and the compiler resolves the activation before it embeds an Effect in an offer, since the embedded copy is compiled without its spell. A compiled entry is not stored, so a change to its shape (RULES-6: one `activeEffectPlans` list, entry version 5) needs no migration; but an action paused across that deploy is refused by its currentness checksum, so a deploy that changes the compiled entry version must fall inside a window with no unfinished Run (step 1 of the deploy order above).

## Open points

- **Reduced-to-0 gates across several blocks in one save band: closed in 4b, no change.** A follow-up save band is not a ResultBlock: it is `{ kind: 'OUTCOMES', resultKind, gate?, outcomes }` on the save outcome (`packages/schema/src/effects/followUpSave.ts`), and this ADR gives `results` to paths, options, rows and tiers only. So a band still holds one gate, and the band-wide branch of the receipt check (`heldBackByReducedToZeroGate` in `packages/schema/src/shared/ruleExecutionMechanics.ts`) stays exact. Blocks of a test path are exact per block, because each gated proposal binds `reducedToZeroByNodeId` itself: `reducedToZeroGate.test.ts` proves a gate in one block judging damage of an earlier block of the same path. If a later slice gives a band a block list, its gated proposals bind the gate input themselves and the band-wide branch is removed.
