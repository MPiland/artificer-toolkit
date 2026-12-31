import { describe, expect, it } from 'vitest'

import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import { ABILITY_CODE, srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { authoredSourceFacts } from './authoredSourceFacts.js'
import { resolveNodeRuntime } from './nodeRuntimeService.js'
import { createNodeRuntimeSourceReader } from './systemSourceRows.js'

/** Facet filters that offer only what the selected class, resource or feature holds. */

const charge = (id: string, resetKind: string) => ({
  id,
  limitKind: 'FIXED_AMOUNT',
  resetKind,
  scalingKind: 'NONE',
  amount: 1
})

const saves = (id: string, ability: string) => ({
  id,
  proficiencyKind: 'SAVE_ABILITY',
  authoringModeKind: 'SELECTED',
  abilities: [ability]
})

const facts = (subjectKind: string, document: unknown) =>
  authoredSourceFacts({
    subjectKind,
    checksum: 'a'.repeat(64),
    document
  } as unknown as Parameters<typeof authoredSourceFacts>[0])

const classFacts = facts('CLASS', {
  id: 'homebrew-class',
  label: 'Homebrew',
  category: 'BASE',
  multiclass: {},
  spellcasting: { ability: ABILITY_CODE.INTELLIGENCE },
  proficiencies: [saves('class-saves', ABILITY_CODE.WISDOM)],
  resources: { id: 'homebrew-resource', label: 'Focus', charges: charge('focus', 'LONG_REST') },
  features: [
    {
      id: 'homebrew-feature',
      label: 'Homebrew Feature',
      charges: charge('pool', 'DAWN'),
      // A granted spell's charges are the grant's own, not a pool the Feature spends.
      grants: { spells: [{ id: 'spell-grant', charges: charge('spell-charge', 'SHORT_REST') }] },
      options: [
        {
          id: 'spending-option',
          label: 'Runs an action',
          actionReference: { featureId: 'other-feature', chargeCost: 1 }
        },
        { id: 'free-option', label: 'Spends nothing' }
      ]
    },
    { id: 'plain-feature', label: 'No pool' }
  ]
})

const backgroundFacts = facts('BACKGROUND', {
  id: 'homebrew-background',
  label: 'Homebrew',
  proficiencies: [saves('background-saves', ABILITY_CODE.CHARISMA)]
})

async function offered(context: Record<string, unknown>, condition: object, nodeId: string) {
  const reader = createNodeRuntimeSourceReader({
    coreCodes: dnd5eCoreCodeAdapter.lists,
    system: srdSystemRecord,
    readAuthoredRows: (table) =>
      [classFacts, backgroundFacts].flatMap(
        ({ rows }) => (rows as Record<string, never[] | undefined>)[table] ?? []
      ),
    readReusableDefinitions: async () => []
  })
  const resolved = await resolveNodeRuntime(reader, {
    mapId: 'facet',
    systemId: srdSystemRecord.id,
    values: {
      groups: [
        { contexts: [{ ...context, authoringModeKind: 'SELECTED', conditions: [condition] }] }
      ]
    }
  })
  const select = resolved.scopes
    .flatMap((scope) => scope.steps.flatMap((step) => step.sections))
    .flatMap((section) => section.nodes)
    .find((node) => node.id === nodeId && node.visible)
  return select && 'options' in select ? select.options.map(({ value }) => value) : []
}

const predicate = (predicateCode: string) => ({
  kind: 'PREDICATE',
  predicateCode,
  authoringModeKind: 'SELECTED'
})

describe('facet filters read from stored source facts', () => {
  const ofClass = { subject: 'CLASS', classIds: ['homebrew-class'] }
  const ofResource = { subject: 'RESOURCE', resourceIds: ['homebrew-resource'] }
  const ofFeature = { subject: 'FEATURE', featureIds: ['homebrew-feature'] }
  const ofSpendingOption = { subject: 'OPTION', optionIds: ['spending-option'] }
  const ofFreeOption = { subject: 'OPTION', optionIds: ['free-option'] }
  const ofPlainFeature = { subject: 'FEATURE', featureIds: ['plain-feature'] }

  it.each([
    ['SPELLCASTING_ABILITY', ofClass, 'predicateAbilities', [ABILITY_CODE.INTELLIGENCE]],
    ['SAVE_ABILITY_PROFICIENCY', ofClass, 'predicateSingleAbility', [ABILITY_CODE.WISDOM]],
    ['CHARGE_RESET_KIND', ofResource, 'predicateChargeResetKind', ['LONG_REST']],
    ['CHARGE_LIMIT_KIND', ofResource, 'predicateChargeLimitKind', ['FIXED_AMOUNT']],
    ['CHARGE_RESET_KIND', ofFeature, 'predicateChargeResetKind', ['DAWN']],
    ['CHARGE_RESET_KIND', ofSpendingOption, 'predicateChargeResetKind', ['DAWN']],
    ['CHARGE_RESET_KIND', ofFreeOption, 'predicateChargeResetKind', []],
    ['CHARGE_LIMIT_KIND', ofFeature, 'predicateChargeLimitKind', ['FIXED_AMOUNT']],
    ['CHARGE_LIMIT_KIND', ofSpendingOption, 'predicateChargeLimitKind', ['FIXED_AMOUNT']],
    ['CHARGE_LIMIT_KIND', ofFreeOption, 'predicateChargeLimitKind', []],
    ['CHARGE_RESET_KIND', ofPlainFeature, 'predicateChargeResetKind', []]
  ])('offers what %s can match for %o', async (code, context, nodeId, held) => {
    expect(await offered(context, predicate(code), nodeId)).toEqual(held)
  })

  it('offers the proficiency kinds a selected background grants', async () => {
    const ofBackground = { subject: 'BACKGROUND', backgroundIds: ['homebrew-background'] }
    const exists = {
      kind: 'EXISTS',
      relationCode: 'PROFICIENCY_GRANT',
      authoringModeKind: 'SELECTED'
    }

    expect(await offered(ofBackground, exists, 'existsProficiencyKind')).toEqual(['SAVE_ABILITY'])
  })
})
