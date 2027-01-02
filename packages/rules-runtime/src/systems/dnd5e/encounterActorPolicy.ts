import {
  encounterActorRuleInputSchema,
  encounterActorRuleOutputSchema,
  type EncounterActorRuleInput,
  type EncounterActorRuleOutput
} from '@artificer-toolkit/schema/api/encounterActorRules'
import { abilityModifier } from './abilityModifier.js'
import { creatureBonusTotal, type CreatureBonusFacts } from './creatureBonuses.js'

/** How many uses a Creature's Feature has; null for a limit that only a Character resolves. */
export function resolveFeatureUseMaximum(
  charge: EncounterActorRuleInput['actors'][number]['featureResources'][number]['charge'],
  facts: CreatureBonusFacts
): number | null {
  if (
    charge === null ||
    charge.limitKind === 'SOURCE_CHARGES' ||
    charge.scalingKind !== 'NONE' ||
    (charge.limitKind !== 'FIXED_AMOUNT' && charge.limitKind !== 'ABILITY_MODIFIER')
  ) {
    return null
  }
  const base =
    charge.limitKind === 'FIXED_AMOUNT'
      ? charge.amount
      : creatureBonusTotal([{ ...charge, bonusKind: 'ABILITY_BONUS' }], facts)
  const bonuses = creatureBonusTotal(charge.bonuses ?? [], facts)
  return base === null || bonuses === null ? null : Math.max(0, Math.floor(base + bonuses))
}

/** Pure D&D Encounter actor policy; application reconciliation owns usage clamping. */
export function evaluateDnd5e2014EncounterActors(candidate: unknown): EncounterActorRuleOutput {
  const input = encounterActorRuleInputSchema.parse(candidate)
  return encounterActorRuleOutputSchema.parse({
    actors: input.actors.map((actor) => ({
      actorId: actor.actorId,
      initiativeModifier:
        actor.initiativeAbilityDefinitionId === undefined ||
        actor.initiativeAbilityDefinitionId === null ||
        actor.abilityScores[actor.initiativeAbilityDefinitionId] === undefined
          ? 0
          : abilityModifier(actor.abilityScores[actor.initiativeAbilityDefinitionId]),
      savingThrowDefinitions: Object.entries(actor.abilityScores)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([abilityDefinitionId, score]) => ({
          abilityDefinitionId,
          modifier:
            abilityModifier(score) + (actor.saveProficiencyBonuses[abilityDefinitionId] ?? 0),
          rollMode: 'NORMAL' as const,
          contributors: []
        })),
      featureResources: actor.featureResources.map((feature) => {
        const maximum = resolveFeatureUseMaximum(feature.charge, {
          abilityScores: actor.resourceAbilityScores,
          proficiencyBonus: actor.proficiencyBonus
        })
        const used = maximum === null ? 0 : feature.used
        return {
          featureId: feature.featureId,
          maximum,
          reconciliationPolicy: maximum === null ? null : ('CLAMP_USED_TO_MAXIMUM' as const),
          rawUsed: feature.used,
          used,
          remaining: maximum === null ? null : Math.max(0, maximum - used),
          resetKind:
            maximum === null ||
            feature.charge === null ||
            feature.charge.limitKind === 'SOURCE_CHARGES'
              ? null
              : feature.charge.resetKind
        }
      })
    }))
  })
}
