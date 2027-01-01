import { describe, expect, it } from 'vitest'

import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import {
  DND5E_CONSTITUTION_ABILITY_DEFINITION_ID,
  dnd5eMaintenanceLinkCapabilityAdapter
} from '@artificer-toolkit/rules-runtime/systems/dnd5e/concentrationPolicy'
import { evaluateSrdCharacter } from '@artificer-toolkit/rules-runtime/testing/dnd5eSrdCharacter'
import { steadyFocusFeat } from '@artificer-toolkit/rules-runtime/testing/steadyFocusFeat'
import { parsePublicationDocument } from '@artificer-toolkit/rules-runtime/authoredPublicationRead'
import { featAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/feat'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { normalizeNodeRuntimeValues, resolveNodeRuntime } from './nodeRuntimeService.js'
import { createSrdNodeRuntimeReader } from '../tests/srdSourceReader.js'

/**
 * RULES-9.T8 (D245): a homebrew feat in the style of War Caster changes the saves its holder makes
 * to keep Concentration. Its author says so with a restriction, not by picking a rule record.
 */

const reader = createSrdNodeRuntimeReader(dnd5eCoreCodeAdapter.lists)
const systemId = srdSystemRecord.id
const advantage = steadyFocusFeat({
  modifierKind: 'ROLL_INFLUENCE',
  payload: { influence: 'ADVANTAGE' }
})
const bonus = steadyFocusFeat({ modifierKind: 'BONUS', payload: { valueKind: 'FIXED', amount: 2 } })

function wizardWith(...feats: readonly (typeof advantage)[]) {
  const { output } = evaluateSrdCharacter({
    classes: [{ label: 'Wizard', level: 5 }],
    feats
  })
  return output
}

function constitutionSave(output: ReturnType<typeof wizardWith>) {
  return output.savingThrowDefinitions.find(
    (save) => save.abilityDefinitionId === DND5E_CONSTITUTION_ABILITY_DEFINITION_ID
  )
}

function concentrationSave(
  output: ReturnType<typeof wizardWith>,
  targetDerivedFacts: Record<string, unknown> = {}
) {
  return dnd5eMaintenanceLinkCapabilityAdapter.saveFacts({
    appliedDamage: 5,
    heldCount: 1,
    spellLevel: 1,
    targetActorId: 'holder',
    target: { effectiveRulePolicyOutput: output, targetDerivedFacts, conditionMechanics: [] }
  })
}

describe('a feat for saves made to keep Concentration', () => {
  it.each([advantage, bonus])('passes the feat node map exactly as authored', async (feat) => {
    const result = await normalizeNodeRuntimeValues(reader, {
      mapId: 'feat',
      systemId,
      values: structuredClone(feat) as unknown as Record<string, unknown>
    })
    expect(result.clearedPaths).toEqual([])
    expect(result.values).toMatchObject({ grants: feat.grants })
    expect(featAuthoredDtoSchema.safeParse(result.values).success).toBe(true)
  })

  it('has no field that picks a rule record on a saving throw modifier', async () => {
    const model = await resolveNodeRuntime(reader, {
      mapId: 'modifierGrant',
      systemId,
      values: { valueDomainCode: 'SAVING_THROW_MODIFIER', domain: { ability: 'CONSTITUTION' } }
    })
    const shown = [model, ...model.scopes].flatMap((scope) =>
      scope.steps
        .flatMap((step) => step.sections.flatMap((section) => section.nodes))
        .filter((node) => node.visible)
        .map((node) => node.label)
    )
    expect(shown).toContain('Ability')
    expect(shown).not.toContain('Rule')
  })

  it('cannot be activated for every save except that one, which no save row could apply', () => {
    expect(() => parsePublicationDocument('FEAT', advantage)).not.toThrow()
    const everyOtherSave = structuredClone(advantage)
    const condition =
      everyOtherSave.grants?.modifiers?.[0]?.restrictions?.groups[0]?.contexts[0]?.conditions?.[0]
    if (!condition) throw new Error('The feat restricts no saving throw.')
    condition.constraint = 'EXCLUDE'
    expect(() => parsePublicationDocument('FEAT', everyOtherSave)).toThrow(
      'Concentration Save supports only Must Match.'
    )
  })

  it('gives its holder advantage on that save and leaves every other save alone', () => {
    const output = wizardWith(advantage)
    expect(concentrationSave(output).rollMode).toBe('ADVANTAGE')
    expect(constitutionSave(output)?.rollMode).toBe('NORMAL')
    expect(concentrationSave(wizardWith()).rollMode).toBe('NORMAL')
  })

  it('adds a flat bonus to that save alone', () => {
    const output = wizardWith(bonus)
    const plain = constitutionSave(wizardWith())?.modifier ?? Number.NaN
    expect(concentrationSave(output).modifier).toBe(plain + 2)
    expect(constitutionSave(output)?.modifier).toBe(plain)
  })

  it('keeps what a condition already does to the save', () => {
    const output = wizardWith(advantage)
    // Exhaustion at level 3: disadvantage on every save, held on the derived save rows (D94).
    const exhaustion = {
      sourceId: 'condition:exhaustion',
      grantId: null,
      domainKey: 'condition:holder',
      influence: 'DISADVANTAGE',
      source: {
        kind: 'CONDITION',
        id: '00000000-0000-4000-8000-00000000d101',
        holderActorId: '00000000-0000-4000-8000-00000000d102'
      }
    }
    const savingThrowDefinitions = output.savingThrowDefinitions.map((save) => ({
      ...save,
      rollMode: 'DISADVANTAGE',
      contributors: [...save.contributors, exhaustion]
    }))
    const save = concentrationSave(output, { savingThrowDefinitions })
    expect(save.rollMode).toBe('NORMAL')
    expect(save.contributors.map(({ influence }) => influence).sort()).toEqual([
      'ADVANTAGE',
      'DISADVANTAGE'
    ])
  })
})
