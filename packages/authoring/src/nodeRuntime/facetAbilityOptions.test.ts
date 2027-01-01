import { describe, expect, it } from 'vitest'

import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import { facetPlaceMapIds } from '@artificer-toolkit/shared/core'
import { ABILITY_CODE, srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { resolveNodeRuntime } from './nodeRuntimeService.js'
import { createNodeRuntimeSourceReader } from './systemSourceRows.js'

/** A condition's ability control holds what the schema stores: one code. */

const reader = createNodeRuntimeSourceReader({
  coreCodes: dnd5eCoreCodeAdapter.lists,
  system: srdSystemRecord,
  readAuthoredRows: () => [],
  readBasicActions: async () => []
})

const EVERY_ABILITY = [...Object.values(ABILITY_CODE)].sort()

async function abilityControls(predicateCode: string) {
  const resolved = await resolveNodeRuntime(reader, {
    mapId: facetPlaceMapIds('FEATURE').facet,
    systemId: srdSystemRecord.id,
    values: {
      groups: [
        {
          contexts: [
            {
              subject: 'CHARACTER',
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
        ? [{ type: node.type, offered: node.options.map(({ value }) => value).sort() }]
        : []
    )
}

describe('facet ability controls', () => {
  it.each(['ABILITY_SCORE', 'SAVE_ABILITY_PROFICIENCY'])(
    'offers a Character %s condition one of every System ability',
    async (predicateCode) => {
      expect(await abilityControls(predicateCode)).toEqual([
        { type: 'SELECT_SINGLE', offered: EVERY_ABILITY }
      ])
    }
  )
})
