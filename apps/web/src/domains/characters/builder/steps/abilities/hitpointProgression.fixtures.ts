import { HITPOINT_CALCULATION_METHOD_CODE } from '@artificer-toolkit/shared/core'
import { characterBuilderPayloadFixture } from '../../fixtures/characterBuilder.fixtures'
import { selectOptions } from '../../selection/optionProjection'
import { toCharacterFormValues } from '../../shared/formNormalization'
import type { CharacterFormValues } from '../../core/characterBuilder.types'
import { syncHitpointLevels } from './characterAbilities'

type HitpointMethod = CharacterFormValues['intent']['hitpoints']['method']

/** Hit point summary inputs for a Character with the given class levels (Constitution 13). */
export function createHitpointProgressionFixture({
  classes,
  method = HITPOINT_CALCULATION_METHOD_CODE.FIXED
}: {
  classes: { classId: string; classLevel: number }[]
  method?: HitpointMethod
}) {
  const base = toCharacterFormValues(characterBuilderPayloadFixture)
  const character: CharacterFormValues = {
    ...base,
    intent: { ...base.intent, classes, hitpoints: { method, levels: [] } }
  }
  const { references, resolution } = characterBuilderPayloadFixture
  const rows = syncHitpointLevels({
    character,
    classReferences: references.classes,
    resolvedAbilityScores: resolution.summary.abilities,
    rows: []
  })

  return {
    abilityOptions: selectOptions(references.abilities),
    character,
    classReferences: references.classes,
    isManual: method === HITPOINT_CALCULATION_METHOD_CODE.MANUAL,
    resolvedAbilityScores: resolution.summary.abilities,
    rows
  }
}
