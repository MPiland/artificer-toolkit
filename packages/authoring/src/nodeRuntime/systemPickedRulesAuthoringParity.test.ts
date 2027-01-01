import { describe, expect, it } from 'vitest'

import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import { approachReactionCreature } from '@artificer-toolkit/rules-runtime/testing/approachReaction'
import { creatureAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/creature'
import { getValueAtPath } from '@artificer-toolkit/shared/utils'
import {
  SRD_BASIC_ACTION_DEFINITIONS,
  SRD_BASIC_ACTION_IDS
} from '@artificer-toolkit/source-data/srd/basicActions.js'
import { wolf } from '@artificer-toolkit/source-data/srd/creatures/wolf.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { normalizeNodeRuntimeValues, resolveNodeRuntime } from './nodeRuntimeService.js'
import { createSrdNodeRuntimeReader } from '../tests/srdSourceReader.js'

/**
 * RULES-9.T8 (D245): no field asks an author for an internal rule record. Where an author names an
 * action, the list holds the System's basic actions taken on a turn alone; the System picks every other record.
 */

const reader = createSrdNodeRuntimeReader(dnd5eCoreCodeAdapter.lists)
const systemId = srdSystemRecord.id

async function shownNodes(mapId: string, values: Record<string, unknown>) {
  const model = await resolveNodeRuntime(reader, { mapId, systemId, values })
  return model.steps
    .flatMap((step) => step.sections.flatMap((section) => section.nodes))
    .filter((node) => node.visible)
}

describe('fields that named a rule record', () => {
  it.each([
    ['pathLifecycleGrantedAction', { activation: 'BONUS_ACTION' }],
    ['pathLifecycleEndTrigger', { event: 'ACTION_USED_ON_HOLDER' }]
  ])('offers the basic actions taken on a turn alone on %s', async (mapId, values) => {
    const actions = (await shownNodes(mapId, values)).find((node) => node.label === 'Actions')
    if (!actions || !('options' in actions)) throw new Error(`${mapId} shows no Actions.`)
    expect(actions.options.map(({ value, label }) => ({ value, label })).sort(byLabel)).toEqual(
      SRD_BASIC_ACTION_DEFINITIONS.filter(({ label }) => label !== 'Opportunity Attack')
        .map(({ id, label }) => ({ value: id, label }))
        .sort(byLabel)
    )
  })

  it('clears a reaction stored as a granted action', async () => {
    const result = await normalizeNodeRuntimeValues(reader, {
      mapId: 'pathLifecycleGrantedAction',
      systemId,
      values: {
        activation: 'BONUS_ACTION',
        actionDefinitionIds: [SRD_BASIC_ACTION_IDS.DASH, SRD_BASIC_ACTION_IDS.OPPORTUNITY_ATTACK]
      }
    })
    expect(getValueAtPath(result.values, ['actionDefinitionIds'])).toEqual([
      SRD_BASIC_ACTION_IDS.DASH
    ])
  })

  it('asks a movement reaction for its trigger and no rule', async () => {
    const labels = (await shownNodes('reactionTrigger', { kind: 'MOVEMENT' })).map(
      (node) => node.label
    )
    expect(labels).not.toContain('Eligibility rule')
  })

  it('passes a homebrew reaction to a creature entering reach exactly as authored', async () => {
    const creature = approachReactionCreature(wolf, 'Bite')
    const result = await normalizeNodeRuntimeValues(reader, {
      mapId: 'creature',
      systemId,
      values: structuredClone(creature) as unknown as Record<string, unknown>
    })
    expect(result.clearedPaths).toEqual([])
    expect(getValueAtPath(result.values, ['features'])).toEqual(creature.features)
    expect(creatureAuthoredDtoSchema.safeParse(result.values).success).toBe(true)
  })
})

function byLabel(left: { label: string }, right: { label: string }) {
  return left.label.localeCompare(right.label)
}
