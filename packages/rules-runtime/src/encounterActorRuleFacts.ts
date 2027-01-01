import {
  encounterCreatureRuleFactsSnapshotSchema,
  encounterActorRuleInputSchema,
  type EncounterActorRuleInput
} from '@artificer-toolkit/schema/api/encounterActorRules'
import { serverUuidIdentityDtoSchema } from '@artificer-toolkit/schema/shared/serverUuidIdentity'
import { damageDefenseDtoSchema } from '@artificer-toolkit/schema/shared/damageDefense'
import type { DamageDefenseKind } from '@artificer-toolkit/shared/core'

import type { SourceDamageDefense } from './grantedDefenses.js'
import { featureChargeUsed, snapshotFeatureDefinitions } from './encounterActorState.js'

type EncounterActorRuleFactActor = {
  id: string
  kind: string
  systemId: string | null
  snapshot: unknown
  resources: unknown
}

type EncounterActorRuleFactInput = {
  actors: readonly EncounterActorRuleFactActor[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function snapshotRuleFacts(actor: EncounterActorRuleFactActor): {
  abilityScores: Record<string, number>
  checkTotals: Record<string, number>
  saveProficiencyBonuses: Record<string, number>
  resourceAbilityScores: Record<string, number>
  initiativeAbilityDefinitionId: string | null
  vocabularySnapshot: { id: string; version: number; checksum: string } | null
} {
  const empty = {
    abilityScores: {},
    checkTotals: {},
    saveProficiencyBonuses: {},
    resourceAbilityScores: {},
    initiativeAbilityDefinitionId: null,
    vocabularySnapshot: null
  }
  if (actor.kind !== 'CREATURE') return empty
  const snapshot = isRecord(actor.snapshot) ? actor.snapshot : null
  const parsed = encounterCreatureRuleFactsSnapshotSchema.safeParse(snapshot?.ruleFacts)
  if (!parsed.success || parsed.data.gameSystemId !== actor.systemId) return empty
  const ruleFacts = parsed.data
  return {
    abilityScores: ruleFacts.abilityScores ?? {},
    checkTotals: ruleFacts.checkTotals ?? {},
    saveProficiencyBonuses: ruleFacts.saveProficiencyBonuses,
    resourceAbilityScores: ruleFacts.resourceAbilityScores ?? {},
    initiativeAbilityDefinitionId: ruleFacts.initiativeAbilityDefinitionId,
    vocabularySnapshot: {
      id: ruleFacts.vocabularySnapshotId,
      version: ruleFacts.vocabularySnapshotVersion,
      checksum: ruleFacts.vocabularySnapshotChecksum
    }
  }
}

function normalizedIdentityList(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null
  const ids = new Set<string>()
  for (const candidate of value) {
    const parsed = serverUuidIdentityDtoSchema.safeParse(candidate)
    if (!parsed.success || ids.has(parsed.data)) return null
    ids.add(parsed.data)
  }
  return [...ids].sort()
}

/**
 * The stat block's damage defenses, one per damage type: those that always apply, and those only an
 * attack without a bypassing trait meets ("from nonmagical attacks"). Malformed data gives null,
 * which leaves protection unnormalized.
 */
function damageDefenseFacts(value: unknown) {
  if (!Array.isArray(value)) return null
  const defenses = new Map<string, { kind: DamageDefenseKind; damageTypeId: string }>()
  const sourceDefenses: SourceDamageDefense[] = []
  for (const entry of value) {
    const parsed = damageDefenseDtoSchema.safeParse(entry)
    if (!parsed.success) return null
    const { kind, damageTypeIds, bypassedBy } = parsed.data
    for (const damageTypeId of damageTypeIds)
      if (kind !== 'VULNERABILITY' && bypassedBy?.length)
        sourceDefenses.push({
          kind,
          damageTypeId,
          sourceQualifier: [
            [
              {
                kind: 'SOURCE_TRAIT',
                constraint: 'EXCLUDE',
                mode: 'SELECTED',
                requiredIds: [...new Set(bypassedBy)].sort()
              }
            ]
          ]
        })
      else defenses.set(`${damageTypeId}:${kind}`, { kind, damageTypeId })
  }
  const byDamageType = (
    left: { kind: string; damageTypeId: string },
    right: { kind: string; damageTypeId: string }
  ) => left.damageTypeId.localeCompare(right.damageTypeId) || left.kind.localeCompare(right.kind)
  return {
    defenses: [...defenses.values()].sort(byDamageType),
    sourceDefenses: sourceDefenses.sort(byDamageType)
  }
}

function snapshotTargetProtection(actor: EncounterActorRuleFactActor) {
  if (actor.kind === 'CUSTOM') {
    return {
      status: 'NORMALIZED' as const,
      defenses: [],
      sourceDefenses: [],
      conditionImmunityIds: [],
      spellSchoolImmunityIds: []
    }
  }
  if (actor.kind !== 'CREATURE') return { status: 'NOT_NORMALIZED' as const }
  const snapshot = isRecord(actor.snapshot) ? actor.snapshot : null
  const payload = isRecord(snapshot?.payload) ? snapshot.payload : null
  if (!payload) return { status: 'NOT_NORMALIZED' as const }
  const damageDefenses = damageDefenseFacts(payload.damageDefenses)
  const conditionImmunityIds = normalizedIdentityList(payload.conditionImmunities)
  if (damageDefenses === null || conditionImmunityIds === null)
    return { status: 'NOT_NORMALIZED' as const }
  // A stat block carries no spell school immunities; its features grant them (folded elsewhere).
  return {
    status: 'NORMALIZED' as const,
    ...damageDefenses,
    conditionImmunityIds,
    spellSchoolImmunityIds: []
  }
}

export function buildEncounterActorRuleFacts(
  encounter: EncounterActorRuleFactInput,
  effectiveScalarValuesByActorId: ReadonlyMap<string, Readonly<Record<string, number>>> = new Map()
): EncounterActorRuleInput {
  return encounterActorRuleInputSchema.parse({
    contractVersion: 1,
    actors: encounter.actors
      .filter((actor) => actor.kind !== 'CHARACTER')
      .map((actor) => {
        const facts = snapshotRuleFacts(actor)
        const effective = effectiveScalarValuesByActorId.get(actor.id)
        if (
          effective &&
          Object.entries(effective).some(([id, value]) => facts.abilityScores[id] !== value)
        ) {
          for (const [id, value] of Object.entries(effective)) {
            if (!(id in facts.abilityScores) || !Number.isSafeInteger(value) || value < 0) {
              throw new Error('Encounter actor scalar facts are unavailable.')
            }
          }
          facts.abilityScores = { ...facts.abilityScores, ...effective }
        }
        return {
          actorId: actor.id,
          ...facts,
          targetProtection: snapshotTargetProtection(actor),
          featureResources: snapshotFeatureDefinitions(actor).map((feature) => ({
            featureId: feature.id,
            charge: feature.charges ?? null,
            used: featureChargeUsed(actor, feature.id)
          }))
        }
      })
  })
}
