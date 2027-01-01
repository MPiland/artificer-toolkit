# ADR 0044: A spell states its casting time once

- **Status:** accepted (RULES-8, D243). Slice 1 shipped the casting-time contract, the SRD corpus, the display readers and the stored-data conversion. Slice 2 made casting effects inherit the activation. Slice 3 added the generic `DAMAGED_BY_CREATURE` reaction trigger for an action at one creature (an attack, a save or automatic damage). Slice 4 extended the post-commit reaction offer to every multi-creature commit (point areas, chosen lists and rays). **Release condition (met by slice 4):** nothing from this ADR was to reach staging until Hellish Rebuke is also offered after area damage such as a Fireball (see "SRD corrections")
- **Date:** 2026-12-31
- **Scope:** `packages/schema/src/subjects/castingTime.ts`, `packages/shared/src/domains/subjects/{core,authored,maps,compilers}/spell.ts`, the spell catalogue columns, the SRD spells in `packages/source-data`, stored spells in development and staging data
- **Verification:** `packages/source-data/src/srd/spellCastingTimes.test.ts`; `packages/schema/src/__tests__/subject-schema-parsing.test.ts`; `packages/rules-runtime/src/__tests__/{encounterSpellCasting,characterCastModifiers,characterSpellCastActions}.test.ts`; `apps/apis/convex/content/spellPublication.test.ts`; `apps/apis/convex/content/pathResultsConversion.test.ts` and `pathResultsMigration.test.ts`; `srdEffectCompile.golden.txt` (one line moves, see "SRD corrections")

## Context

A spell's casting time was `{ unit: 'ROUND' | 'MINUTE' | 'HOUR', amount }`. `ROUND` stood for an action, a bonus action and a reaction alike, so the action type lived only on the spell's effect (`invocation.activation`). A spell page could not print "1 bonus action", and nothing compared the two statements: four SRD spells were authored with the wrong action type and no test noticed.

## Decision

1. **Five units.** A casting time is an action, a bonus action, a reaction, or a number of minutes or hours, as SRD 5.1 prints it. `ROUND` is removed and nothing reads it afterwards (pre-launch: no compatibility reader).
2. **Only minutes and hours state an amount.** An action, bonus action or reaction is always one.

   ```ts
   type CastingTimeAuthored =
     | { unit: 'ACTION' | 'BONUS_ACTION' }
     | { unit: 'REACTION'; reactionText?: string }
     | { unit: 'MINUTE' | 'HOUR'; amount: number }
   ```

3. **`reactionText` is display text.** It is the printed "which you take when ..." of a reaction spell. It does not decide when the spell is offered: the structured `reactionTrigger` stays on the effect, because one spell can have several (Shield has two).
4. **No guessed default.** A new spell has no casting time; the Guided and Advanced forms leave it blank, and a spell needs one to be activated.
5. **One formatter.** `formatCastingTime` (`@artificer-toolkit/shared/subjects/core`) prints "1 action", "10 minutes" for every reader: the Sheet spell panel, spell detail, lists, previews and copy sources. Catalogue rows carry `castingTimeUnit` and, for minutes and hours only, `castingTimeAmount`.
6. **A casting effect inherits its activation** (slice 2). A spell's effect is a `SpellEffectAuthored`: an `EffectAuthored` whose `invocation.activation` may be blank. A _casting effect_ is an activated effect that no other effect's repeat offer names. It states no activation and takes the spell's: an action, bonus action or reaction as stated, and an action for minutes or hours, because the caster begins a long spell with an action. One resolver (`spellEffectsAsCast` in `packages/shared/src/domains/subjects/compilers/spell.ts`) fills it in, so the compiled spell and the rules engine read what they read before. An effect used on a later turn, which a repeat offer names, states its own. Effects of features, creatures and equipment still state theirs (`EffectAuthored` is unchanged).
7. **Publishing refuses a second, different statement.** `spellPublicationDtoSchema` refuses a casting effect that states an activation other than the one it inherits, and tells the author to clear it or to offer the effect from the one that starts the spell. Publication and the SRD import parse with it. Stored spells are read with `spellAuthoredDtoSchema`, which admits them, so a spell stored before this rule stays readable and usable. Both schemas refuse a casting effect that answers a reaction trigger and leaves its activation blank when the casting time is not a reaction.
8. **Rules that ask about the casting time read it.** A 10-minute spell also compiles to an action, so the action candidate of a spell cast carries `castingTimeUnit` beside `spellLevel`. The two rules that ask for "a casting time of 1 action" read it through `isLongCastingTime`: a cast modifier that changes the activation (Quickened Spell) is not offered on, and refuses, a spell of minutes or hours; and the limit on a bonus action spell in the same turn does not count such a spell as an action spell. No other rule reads a casting time today: there is no readied-spell rule and no spell cast in place of an opportunity attack.
9. **Long casts stay allowed in an Encounter** (D243). Plant Growth ("1 action or 8 hours") is an action; its 8-hour use stays in its description. The action choice of a spell cast (`encounterActionChoiceDtoSchema`) carries the spell's `castingTime`, and the action drawer prints "Takes 10 minutes to cast." for minutes or hours before the cast is committed. It is a read DTO field: nothing is stored, refused or confirmed a second time.

## SRD corrections

All 319 spells restate their casting time; their compiled actions do not change, with one exception.

- **Hellish Rebuke** printed "1 reaction" and was authored as an action. Its effect now costs a reaction. Slices 1 and 2 left it refused in an Encounter (the D&D compiler refuses a reaction with no registered trigger). Slice 3 authors it with the `DAMAGED_BY_CREATURE` trigger (`requiresSight`, `damagerWithinFeet: 60`), so its golden line is a compiled save again and the room offers it through the post-commit reaction offer (D219), cast at the creature that dealt the damage. **Area damage raises the offer too (slice 4):** a point area, a chosen list and a list of rays commit through the area contract, whose commit input now carries `reactionOffers`; the same planner plans one offer for each Character the cast damaged, so Hellish Rebuke is offered after a Fireball, and the release condition above is met.
- Divine Word, Flame Blade and Magic Weapon were the other three; RULES-3.T1 had already corrected them to bonus actions.

## Stored data

The conversion is part of `convertPathResults` (`apps/apis/convex/content/pathResultsConversion.ts`), so `content/pathResultsMigration:run` carries it in the same run as [ADR 0043](0043-effect-path-results-array.md) and a second run converts nothing.

**Rule** (`statedCastingTime`). A record that holds a casting time in rounds, a spell document or its compiled projection, also holds the effects that decide it:

| stored                                                  | becomes   | report reason         |
| ------------------------------------------------------- | --------- | --------------------- |
| 1 round, casting effect is an action, bonus or reaction | that unit | `CASTING_EFFECT`      |
| 1 round, casting effect is Free                         | action    | `FREE_CASTING_EFFECT` |
| 1 round, no effect that is cast                         | action    | `NO_CASTING_EFFECT`   |
| more than 1 round                                       | 1 minute  | `SEVERAL_ROUNDS`      |

The casting effect is the first effect with an activation that no `REPEAT_SOURCE_PATH` offer names. Minutes and hours are already in the new form.

**Restated activations** (`withInheritedActivations`, slice 2). In what an author wrote, a published document or a draft, a casting effect whose stored activation equals the one it now inherits loses it. One that differs keeps it, for example a Free casting effect or a bonus action on a 1-minute spell: the spell stays readable and usable, and publishing it again asks the author to settle the two (decision 7). A draft that has not finished its casting time is left alone. Compiled projections and Run snapshots are not touched: they hold the activation each effect runs with. A second run changes nothing.

**Report.** Besides the counts and refusals of ADR 0043, the report holds `castingTimeCount` and `castingTimes` (the first 1,000): `{ table, id, label, rounds, castingTime, reason }`, where `castingTime` is the printed form ("1 bonus action"). It also holds `keptActivationCount` and `keptActivations` (the first 1,000): `{ table, id, label, effect, activation, castingTime }` for each casting effect that keeps a stated activation, where `effect` is its position in the spell, starting at 1. A draft and its published version each have a row. Canonical spells are not listed: the seed replaces them.

**Root catalogue facts.** `authoredRoots.catalogue.spell.castingTime` holds the casting time without the effects, so the runner's `authoredRoots` store takes it from the converted current version, and refuses a root whose current version states none. It does so for canonical roots too, because the seed parses the stored facts of the root it replaces.

**This is a narrowing change.** `authoredRoots.catalogue` and `authoredSpellClasses.entry` are typed columns, and both lose `ROUND`. Unlike ADR 0043 alone, the Convex deploy therefore cannot be pushed over rows stored in rounds. Step 2 of ADR 0043's deploy order becomes the two deploys of the [release runbook](../runbooks/phase-8-2-release.md): a transitional deploy with `{ schemaValidation: false }`, the migration and the seed, then the normal deploy, which fails if a row is still stored in rounds. Canonical spell-class rows and canonical documents stay in rounds until the seed replaces them, so the seed runs before the normal deploy.

## Consequences

- A spell page prints the casting time the book prints, and a reaction spell prints when it can be cast.
- A corpus spell whose two statements disagree fails a test instead of shipping.
- An author states the action type once. The spell form's "Action Cost" is optional on a spell's effect and is filled in only for an effect used on a later turn.
- A minutes-long spell can no longer be quickened, and no longer blocks or is blocked by a bonus action spell in the same turn.
