import type { CompiledSpell } from '@artificer-toolkit/shared/subjects/compilers'
import type {
  CharacterRulePolicyInput,
  CharacterRulePolicyOutput
} from '@artificer-toolkit/schema/api/characterRules'
import type { ActiveRuleEffectRecord } from '@artificer-toolkit/schema/projections/activeRuleEffectPersistence'
import type { SystemVocabularySnapshot } from '@artificer-toolkit/schema/projections/systemVocabulary'
import {
  evaluateInstalledCharacterPolicy,
  resolveInstalledCharacterRollModes
} from '../platformCharacterPolicy.js'
import { buildActiveEffectGrantFoldSources } from './characterGrantFoldSourceFacts.js'
import {
  composeCharacterRulePolicyFacts,
  type CharacterRulePolicyFactsInput,
  type CharacterRulePolicyFactsResult
} from './characterRulePolicyFacts.js'
import {
  assembleCharacterRuleSnapshot,
  type prepareCharacterRuleSources
} from './characterRuleSnapshot.js'
import {
  buildCharacterSpellRuleFacts,
  collectCharacterRuleInputSpellIds
} from './characterSpellRuleFacts.js'

export interface CharacterRuleEvaluationResult extends CharacterRulePolicyFactsResult {
  output: CharacterRulePolicyOutput
}

/**
 * Policy output per parsed facts object. Output depends only on the facts and on the System vocabulary
 * of the context they were parsed for, and composition hands back one facts object per context and
 * unchanged facts, so an evaluation over unchanged facts reuses the earlier output.
 */
const outputByFacts = new WeakMap<object, CharacterRulePolicyOutput>()

/** Evaluates trusted current sources; the calling backend owns source visibility and persistence. */
export function evaluateCharacterRules(
  input: Omit<CharacterRulePolicyFactsInput, 'spellsWithEffects'> & {
    spellsById?: ReadonlyMap<string, CompiledSpell>
    referenceSpellIds?: readonly string[]
  },
  sources?: ReturnType<typeof prepareCharacterRuleSources>
): CharacterRuleEvaluationResult {
  const assembled = assembleCharacterRuleSnapshot(input, sources)
  const spellFacts = buildCharacterSpellRuleFacts(assembled.snapshot, assembled.registry)
  const spellIds = collectCharacterRuleInputSpellIds({
    referenceSpellIds: input.referenceSpellIds,
    spellAccessCandidates: spellFacts.spellAccessCandidates,
    spellSources: assembled.snapshot.spellSources
  })
  const spellsWithEffects = [...spellIds].map((id) => {
    const spell = input.spellsById?.get(id)
    if (!spell || spell.id !== id)
      throw new Error(`Character rule evaluation could not hydrate spell "${id}".`)
    return spell
  })
  const composed = composeCharacterRulePolicyFacts(
    { ...input, spellsWithEffects },
    { assembled, spellFacts }
  )
  let output = outputByFacts.get(composed.facts)
  if (!output) {
    output = resolveInstalledCharacterRollModes({
      gameSystemId: input.character.systemId,
      output: evaluateInstalledCharacterPolicy({
        gameSystemId: input.character.systemId,
        facts: composed.facts
      }),
      vocabularySnapshot: input.context.vocabularySnapshot
    })
    outputByFacts.set(composed.facts, output)
  }
  return { ...composed, output }
}

/**
 * The Character's policy facts with the holder's Active Effect grants folded as `ACTIVE_EFFECT`
 * sources; the same facts object when the holder carries none and none were folded before.
 */
export function withCharacterActiveGrants(
  facts: CharacterRulePolicyInput,
  effects: readonly ActiveRuleEffectRecord[]
): CharacterRulePolicyInput {
  const activeEffects = buildActiveEffectGrantFoldSources(effects)
  // Re-folding replaces earlier grants, so facts folded once fold again to the holder's current set.
  return activeEffects.length || facts.grantFoldFacts.activeEffects.length
    ? { ...facts, grantFoldFacts: { ...facts.grantFoldFacts, activeEffects } }
    : facts
}

/**
 * The evaluation with the holder's Active Effect grants folded in and the policy re-run, the one
 * fold the Sheet and the room both read (SPELLS-8.6). `adjustFacts` applies the room's own fact
 * changes (reduced ability scores) before the re-run; the evaluation comes back as it was when
 * neither changes the facts.
 */
export function evaluateCharacterActiveGrantRules<
  TEvaluation extends { facts: CharacterRulePolicyInput; output: CharacterRulePolicyOutput }
>(input: {
  gameSystemId: string
  evaluation: TEvaluation
  activeEffects: readonly ActiveRuleEffectRecord[]
  vocabularySnapshot: Pick<SystemVocabularySnapshot, 'document'> | undefined
  adjustFacts?: (facts: CharacterRulePolicyInput) => CharacterRulePolicyInput
}): TEvaluation {
  const { evaluation } = input
  const withGrants = withCharacterActiveGrants(evaluation.facts, input.activeEffects)
  const facts = input.adjustFacts ? input.adjustFacts(withGrants) : withGrants
  if (facts === evaluation.facts) return evaluation
  return {
    ...evaluation,
    facts,
    output: resolveInstalledCharacterRollModes({
      gameSystemId: input.gameSystemId,
      output: evaluateInstalledCharacterPolicy({ gameSystemId: input.gameSystemId, facts }),
      vocabularySnapshot: input.vocabularySnapshot
    })
  }
}
