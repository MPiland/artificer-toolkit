import { describe, expect, it } from 'vitest'

import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import { ABILITY_CODE, srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { authoredSourceFacts } from './authoredSourceFacts.js'
import { resolveNodeRuntime } from './nodeRuntimeService.js'
import { createNodeRuntimeSourceReader } from './systemSourceRows.js'

/** A condition's ability control holds what the schema stores: one code, or a list of codes. */

const classFacts = authoredSourceFacts({
  subjectKind: 'CLASS',
  checksum: 'a'.repeat(64),
  document: {
    id: 'homebrew-class',
    label: 'Homebrew',
    category: 'BASE',
    multiclass: {},
    spellcasting: { ability: ABILITY_CODE.INTELLIGENCE },
    proficiencies: [
      {
        id: 'class-saves',
        proficiencyKind: 'SAVE_ABILITY',
        authoringModeKind: 'SELECTED',
        abilities: [ABILITY_CODE.WISDOM]
      }
    ]
  }
} as unknown as Parameters<typeof authoredSourceFacts>[0])

const reader = createNodeRuntimeSourceReader({
  coreCodes: dnd5eCoreCodeAdapter.lists,
  system: srdSystemRecord,
  readAuthoredRows: (table) =>
    (classFacts.rows as Record<string, never[] | undefined>)[table] ?? [],
  readReusableDefinitions: async () => []
})

const EVERY_ABILITY = Object.values(ABILITY_CODE).toSorted()

async function abilityControls(context: Record<string, unknown>, predicateCode: string) {
  const resolved = await resolveNodeRuntime(reader, {
    mapId: 'facet',
    systemId: srdSystemRecord.id,
    values: {
      groups: [
        {
          contexts: [
            {
              ...context,
              authoringModeKind: 'SELECTED',
              conditions: [{ kind: 'PREDICATE', predicateCode, authoringModeKind: 'SELECTED' }]
            }
          ]
        }
      ]
    }
  })
  return resolved.scopes
    .flatMap((scope) => scope.steps.flatMap((step) => step.sections))
    .flatMap((section) => section.nodes)
    .flatMap((node) =>
      node.visible && node.path.at(-1) === 'abilities' && 'options' in node
        ? [{ type: node.type, offered: node.options.map(({ value }) => value).toSorted() }]
        : []
    )
}

const ofCharacter = { subject: 'CHARACTER' }
const ofClass = { subject: 'CLASS', classIds: ['homebrew-class'] }

describe('facet ability controls', () => {
  it.each(['ABILITY_SCORE', 'SAVE_ABILITY_PROFICIENCY', 'SAVING_THROW_ABILITY_BONUS'])(
    'offers a Character %s condition one of every System ability',
    async (predicateCode) => {
      expect(await abilityControls(ofCharacter, predicateCode)).toEqual([
        { type: 'SELECT_SINGLE', offered: EVERY_ABILITY }
      ])
    }
  )

  it('offers a Class save proficiency condition one of the saves the class grants', async () => {
    expect(await abilityControls(ofClass, 'SAVE_ABILITY_PROFICIENCY')).toEqual([
      { type: 'SELECT_SINGLE', offered: [ABILITY_CODE.WISDOM] }
    ])
  })

  it('keeps a list control where the schema stores a list', async () => {
    expect(await abilityControls(ofClass, 'SPELLCASTING_ABILITY')).toEqual([
      { type: 'SELECT_MULTI', offered: [ABILITY_CODE.INTELLIGENCE] }
    ])
  })

  it('offers a Character saving throw condition a list of every System ability', async () => {
    expect(await abilityControls(ofCharacter, 'SAVING_THROW_ABILITY')).toEqual([
      { type: 'SELECT_MULTI', offered: EVERY_ABILITY }
    ])
  })
})
