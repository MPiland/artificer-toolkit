import type { AuthoredPublicationDocument } from '@artificer-toolkit/schema/api/authoredPublication'
import { abilityScoreCapabilityRegistry } from './platformPolicyModules.js'
import { systemCoreCodeRegistry } from './platformSystemCoreCodes.js'
import { unlistedAbilityMessage } from './systemCoreCodeCapability.js'

/**
 * Why an authored Creature's ability scores are not keyed by exactly its System's ability codes,
 * or nothing when they are. Publication shows the reason to the author.
 */
export function findAbilityScoreRefusal(subject: AuthoredPublicationDocument) {
  if (subject.subjectKind !== 'CREATURE') return undefined
  const { systemId, abilityScores } = subject.document
  const codes = systemCoreCodeRegistry.abilityCodes(systemId)
  const unlisted = Object.keys(abilityScores).find((code) => !codes.includes(code))
  if (unlisted !== undefined) return unlistedAbilityMessage(unlisted)
  const missing = codes.filter((code) => !(code in abilityScores))
  if (missing.length > 0) return `The Creature has no score for ${missing.join(', ')}.`
  return undefined
}

/**
 * Throws that reason. Authoring ingress calls it before node-map normalization, which also refuses
 * an unlisted key but does not require a score for every System ability.
 */
export function requireAuthoredAbilities(subject: AuthoredPublicationDocument) {
  const refusal = findAbilityScoreRefusal(subject)
  if (refusal) throw new Error(refusal)
}

/** A new stat block's ability scores: every System ability at the System's default score. */
export function defaultAbilityScores(gameSystemId: string): Record<string, number> {
  const { defaultScore } = abilityScoreCapabilityRegistry.require(gameSystemId)
  return Object.fromEntries(
    systemCoreCodeRegistry.abilityCodes(gameSystemId).map((code) => [code, defaultScore])
  )
}
