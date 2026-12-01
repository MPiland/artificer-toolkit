import type { CharacterAuthored } from '@artificer-toolkit/shared/subjects/authored'
import type { CompiledClass } from '@artificer-toolkit/shared/subjects/compilers'
import { createEmptyCharacterAuthored } from '@artificer-toolkit/shared/character'
import { resolveFeatureOptionEligibility } from './builderEligibility.js'
import { resolveCharacterBuilder } from './builderResolution.js'
import { evaluateCharacterRules } from './characterRuleEvaluation.js'
import { prepareCharacterRuleSources } from './characterRuleSnapshot.js'
import { reconcileCharacterBuilderCharacter } from './builderReconciliation.js'
import {
  expandStartingEquipmentPacks,
  materializeCharacterStartingEquipment
} from './characterStartingEquipmentState.js'
import type { CharacterBuilderContext } from './builderTypes.js'

/** Preview and finalization evaluate the same current sources and server-owned Sheet state. */
/**
 * The Character the Builder evaluates. An active Character keeps its Sheet-owned state. A first
 * create has no Sheet state yet, so it keeps only what the Builder authors: the manual inventory
 * and currency. Everything else in the client state (hit points, play fields) is recomputed.
 */
export function createBuilderCandidateCharacter(
  character: CharacterAuthored,
  current: CharacterAuthored | null | undefined
): CharacterAuthored {
  if (current) return { ...character, state: current.state }
  const empty = createEmptyCharacterAuthored(character).state
  return {
    ...character,
    state: {
      ...empty,
      currency: character.state.currency,
      equipment: { ...empty.equipment, inventory: character.state.equipment.inventory }
    }
  }
}

export async function prepareCharacterBuilderFromContext<
  TContext extends CharacterBuilderContext
>(input: {
  character: CharacterAuthored
  current: CharacterAuthored | null
  mode: 'create' | 'edit'
  finalize?: boolean
  context: TContext
  sourcePreparation?: ReturnType<typeof prepareCharacterRuleSources>
  reloadContextAfterMaterialization?: (
    character: CharacterAuthored,
    context: TContext
  ) => Promise<TContext>
}) {
  const candidate = createBuilderCandidateCharacter(input.character, input.current)
  let context = input.context
  let sourcePreparation = input.sourcePreparation ?? prepareCharacterRuleSources(context)
  let character = await reconcileCharacterBuilderCharacter({
    character: candidate,
    existingCharacter: input.current,
    context,
    evaluate: async (nextCharacter, options) =>
      evaluateCharacterRules(
        {
          ...options,
          character: nextCharacter,
          context,
          spellsById: context.spellsById
        },
        sourcePreparation
      )
  })
  const resolve = () =>
    resolveCharacterBuilder({
      character,
      mode: input.mode,
      context,
      previousCharacter: input.current,
      resolveFeatureOptions: (options) =>
        resolveFeatureOptionEligibility({
          ...options,
          evaluate: async (nextCharacter, eligibilityFacets) =>
            evaluateCharacterRules(
              {
                character: nextCharacter,
                context,
                eligibilityFacets,
                spellsById: context.spellsById
              },
              sourcePreparation
            )
        })
    })
  let resolution = await resolve()
  if (input.finalize && resolution.readiness.ready) {
    // Inventory becomes Sheet-owned after activation, regardless of client-supplied markers.
    for (const decision of [
      character.intent.startingEquipment?.class,
      character.intent.startingEquipment?.background
    ]) {
      if (decision) decision.applied = input.current !== null
    }
    if (!input.current) {
      const primaryClass = resolution.registry.classes.find(
        (row): row is Extract<CompiledClass, { category: 'BASE' }> =>
          row.category === 'BASE' && row.id === character.intent.classes[0]?.classId
      )
      const background = resolution.registry.backgrounds.find(
        (row) => row.id === character.intent.background.backgroundId
      )
      const materialized = materializeCharacterStartingEquipment(character, {
        classStartingEquipment: primaryClass?.startingEquipment,
        classStartingGold: primaryClass?.startingGold,
        backgroundStartingEquipment: background?.startingEquipment
      })
      character = materialized.character
      if (materialized.changed) {
        // GRANTED equipment may not have appeared among chosen IDs before materialization.
        if (!input.reloadContextAfterMaterialization)
          throw new Error('Materialized Character equipment requires a fresh source context.')
        context = await input.reloadContextAfterMaterialization(character, context)
        // Pack contents are known only once the granted packs are loaded.
        const packed = expandStartingEquipmentPacks(
          character,
          materialized.equipmentAdditions,
          context.registry.equipment
        )
        character = packed.character
        if (packed.changed)
          context = await input.reloadContextAfterMaterialization(character, context)
        sourcePreparation = prepareCharacterRuleSources(context)
        resolution = await resolve()
      }
    }
  }
  return { candidate, character, context, resolution, sourcePreparation }
}
