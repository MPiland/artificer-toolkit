# ADR 0044: A spell states its casting time once

- **Status:** accepted (RULES-8, D243). Slice 1 shipped the casting-time contract, the SRD corpus, the display readers and the stored-data conversion. Slices 2 (casting effects inherit the activation) and 3 (a generic "damaged by" reaction trigger) are not built yet
- **Date:** 2026-12-31
- **Scope:** `packages/schema/src/subjects/castingTime.ts`, `packages/shared/src/domains/subjects/{core,authored,maps,compilers}/spell.ts`, the spell catalogue columns, the SRD spells in `packages/source-data`, stored spells in development and staging data
- **Verification:** `packages/source-data/src/srd/spellCastingTimes.test.ts`; `packages/schema/src/__tests__/subject-schema-parsing.test.ts`; `apps/apis/convex/content/pathResultsConversion.test.ts` and `pathResultsMigration.test.ts`; `srdEffectCompile.golden.txt` (one line moves, see "SRD corrections")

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
6. **The casting time and the casting effect agree.** Until slice 2 removes the second statement, a spell states both. `spellCastingTimes.test.ts` runs over every SRD spell and fails when its casting effect does not cost the stated casting time (a spell of a minute or longer costs an action). The test has no exception list.
7. **Slice 2 (target).** A casting effect, one that no repeat offer names, holds no activation and takes the spell's; the compiler fills it in, so the rules engine reads what it reads today. An effect used on a later turn states its own. Rules that ask for "a casting time of 1 action" (Quickened Spell) read the casting time, because a 10-minute spell also compiles to an action.
8. **Long casts stay allowed in an Encounter** (D243). Plant Growth ("1 action or 8 hours") is an action; its 8-hour use stays in its description.

## SRD corrections

All 319 spells restate their casting time; their compiled actions do not change, with one exception.

- **Hellish Rebuke** printed "1 reaction" and was authored as an action. Its effect now costs a reaction. No registered reaction trigger answers "damaged by a creature you can see" yet, and the D&D compiler refuses a reaction without one, so until slice 3 the spell is not offered in an Encounter. Its golden line moves from a compiled save to that refusal.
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

The casting effect is the first effect with an activation that no `REPEAT_SOURCE_PATH` offer names. Effects are not changed: a Free casting effect keeps its Free activation. Minutes and hours are already in the new form.

**Report.** Besides the counts and refusals of ADR 0043, the report holds `castingTimeCount` and `castingTimes` (the first 1,000): `{ table, id, label, rounds, castingTime, reason }`, where `castingTime` is the printed form ("1 bonus action"). A draft and its published version each have a row. Canonical spells are not listed: the seed replaces them.

**Root catalogue facts.** `authoredRoots.catalogue.spell.castingTime` holds the casting time without the effects, so the runner's `authoredRoots` store takes it from the converted current version. It does so for canonical roots too, because the seed parses the stored facts of the root it replaces.

**This is a narrowing change.** `authoredRoots.catalogue` and `authoredSpellClasses.entry` are typed columns, and both lose `ROUND`. Unlike ADR 0043 alone, the Convex deploy therefore cannot be pushed over rows stored in rounds. Step 2 of ADR 0043's deploy order becomes the two deploys of the [release runbook](../runbooks/phase-8-2-release.md): a transitional deploy with `{ schemaValidation: false }`, the migration and the seed, then the normal deploy, which fails if a row is still stored in rounds. Canonical spell-class rows and canonical documents stay in rounds until the seed replaces them, so the seed runs before the normal deploy.

## Consequences

- A spell page prints the casting time the book prints, and a reaction spell prints when it can be cast.
- A corpus spell whose two statements disagree fails a test instead of shipping.
- Until slice 2, an author states the action type twice; nothing refuses homebrew that disagrees. Slice 2 removes the second statement and reports a later effect whose stated activation differs from the one it would inherit.
