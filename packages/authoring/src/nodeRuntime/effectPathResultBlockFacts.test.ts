import { describe, expect, it } from 'vitest'

import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { authoredSourceFacts } from './authoredSourceFacts.js'
import { resolveNodeRuntime } from './nodeRuntimeService.js'
import { createNodeRuntimeSourceReader } from './systemSourceRows.js'

/** A path may hold several result blocks, each with its own duration and outcomes. */

const block = (key: string, durationKind: string, conditionId: string) => ({
  id: `block-${key}`,
  duration: { id: `duration-${key}`, durationKind, amount: 1 },
  outcomes: [{ id: `outcome-${key}`, effectKind: 'CONDITION', conditionId }]
})

const conditionIds = srdSystemRecord.conditionTypes.slice(0, 2).map(({ id }) => id)
const blocks = [block('first', 'MINUTE', conditionIds[0]), block('second', 'HOUR', conditionIds[1])]

function homebrewFacts(selectionKind: string, results: unknown[]) {
  const featureId = 'homebrew-feature'
  const document = {
    id: 'homebrew-class',
    label: 'Homebrew',
    category: 'CLASS',
    features: [
      {
        id: featureId,
        label: 'Homebrew Feature',
        effects: [
          {
            id: 'homebrew-effect',
            invocation: {
              kind: 'ACTION',
              triggerCode: 'ACTIVATED',
              range: { id: 'homebrew-range', rangeKind: 'TOUCH' }
            },
            paths: [{ id: 'homebrew-path', pathCode: 'ON_USE', selectionKind, results }]
          }
        ]
      }
    ]
  }
  return authoredSourceFacts({
    subjectKind: 'CLASS',
    checksum: 'a'.repeat(64),
    document
  } as unknown as Parameters<typeof authoredSourceFacts>[0])
}

describe('source facts for a path with several result blocks', () => {
  it.each([
    ['FIXED', blocks],
    ['CHOICE', [{ id: 'option', resultBlocks: blocks }]],
    ['ROLL_TABLE', [{ id: 'row', resolutionKind: 'RESULT', resultBlocks: blocks }]],
    ['HIT_POINT_TIERS', [{ id: 'tier', resultBlocks: blocks }]]
  ])('keeps one %s path row and every block keyed to it', (selectionKind, results) => {
    const { rows } = homebrewFacts(selectionKind, results)

    expect(rows.effect_paths).toEqual([{ effect_id: 'homebrew-effect', id: 'homebrew-path' }])
    expect(rows.effect_path_result_blocks).toEqual([
      { path_id: 'homebrew-path', result_block_id: 'block-first' },
      { path_id: 'homebrew-path', result_block_id: 'block-second' }
    ])
    expect(rows.effect_result_block_outcomes).toHaveLength(2)
    expect(rows.conditions).toHaveLength(2)
  })

  it('offers the node runtime what both blocks of an On Use path hold', async () => {
    const { rows } = homebrewFacts('FIXED', blocks)
    const reader = createNodeRuntimeSourceReader({
      coreCodes: dnd5eCoreCodeAdapter.lists,
      system: srdSystemRecord,
      readAuthoredRows: (table) => (rows as Record<string, never[]>)[table] ?? [],
      readReusableDefinitions: async () => []
    })

    const resolved = await resolveNodeRuntime(reader, {
      mapId: 'facet',
      systemId: srdSystemRecord.id,
      values: {
        groups: [
          {
            contexts: [
              {
                subject: 'FEATURE',
                authoringModeKind: 'SELECTED',
                featureIds: ['homebrew-feature'],
                conditions: [
                  {
                    kind: 'PREDICATE',
                    predicateCode: 'CONDITION_TYPE',
                    authoringModeKind: 'SELECTED'
                  }
                ]
              }
            ]
          }
        ]
      }
    })

    const conditionTypes = resolved.scopes
      .flatMap((scope) => scope.steps.flatMap((step) => step.sections))
      .flatMap((section) => section.nodes)
      .find((node) => node.id === 'predicateConditionTypeIds' && node.visible)

    expect(conditionTypes).toMatchObject({
      options: conditionIds.map((value) => expect.objectContaining({ value }))
    })
  })

  it.each([
    ['DURATION', 'predicateDurationKind', ['HOUR', 'MINUTE']],
    ['RANGE', 'predicateRangeKind', ['TOUCH']]
  ])('filters %s kinds to what the selected feature holds', async (predicateCode, nodeId, held) => {
    const { rows } = homebrewFacts('FIXED', blocks)
    const reader = createNodeRuntimeSourceReader({
      coreCodes: dnd5eCoreCodeAdapter.lists,
      system: srdSystemRecord,
      readAuthoredRows: (table) => (rows as Record<string, never[]>)[table] ?? [],
      readReusableDefinitions: async () => []
    })

    const resolved = await resolveNodeRuntime(reader, {
      mapId: 'facet',
      systemId: srdSystemRecord.id,
      values: {
        groups: [
          {
            contexts: [
              {
                subject: 'FEATURE',
                authoringModeKind: 'SELECTED',
                featureIds: ['homebrew-feature'],
                conditions: [{ kind: 'PREDICATE', predicateCode, authoringModeKind: 'SELECTED' }]
              }
            ]
          }
        ]
      }
    })

    const select = resolved.scopes
      .flatMap((scope) => scope.steps.flatMap((step) => step.sections))
      .flatMap((section) => section.nodes)
      .find((node) => node.id === nodeId && node.visible)
    const offered = select && 'options' in select ? select.options.map(({ value }) => value) : []

    expect(offered.sort()).toEqual(held)
  })
})
