import { describe, expect, it } from 'vitest'
import type {
  NodeRuntimeObjectGroupNodeDto,
  NodeRuntimeResolveResponseDto
} from '@artificer-toolkit/schema/api/nodeRuntime'
import { checkDcDtoSchema, checkDtoSchema } from '@artificer-toolkit/schema/effects/check'
import { attackSlotSetDtoSchema } from '@artificer-toolkit/schema/features/attackSlots'
import { brownBear } from '@artificer-toolkit/source-data/srd/creatures/brown-bear.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { resolveFixtureNodeRuntime } from '#test/nodeRuntimeResolver'
import { createDefaultAuthoringObjectItem, createDefaultEffect } from './authoringNodeDefaults'

describe('effect default factory', () => {
  it('leaves how a result is picked, and so the results, for the author', () => {
    const [path] = createDefaultEffect(1).paths

    expect(path).not.toHaveProperty('selectionKind')
    expect(path?.results).toEqual([])
  })
})

describe('attack slot default factory', () => {
  it('creates an open slot and filler for the author to complete before publishing', async () => {
    const set = createDefaultAuthoringObjectItem(
      findObjectGroup(
        await resolveFixtureNodeRuntime({
          mapId: 'creatureFeature',
          values: {},
          ancestors: [brownBear as unknown as Record<string, unknown>]
        }),
        'attackSlots'
      )
    )

    const [alternative] = (set as unknown as { alternatives: { slots: object[] }[] }).alternatives
    expect(alternative?.slots).toEqual([{ fillers: [{}] }])
    expect(attackSlotSetDtoSchema.safeParse(set).success).toBe(false)
    expect(
      attackSlotSetDtoSchema.safeParse({
        alternatives: [{ slots: [{ count: 1, fillers: [{ kind: 'ANY_ATTACK' }] }] }]
      }).success
    ).toBe(true)
  })
})

describe('check default factories', () => {
  it('creates an invocation check whose DC and checks await the author', async () => {
    const check = createDefaultAuthoringObjectItem(
      findObjectGroup(
        await resolveFixtureNodeRuntime({
          mapId: 'invocation',
          values: { kind: 'ACTION', triggerCode: 'CHECK' }
        }),
        'check'
      )
    )
    const skill = srdSystemRecord.skills[0]
    if (!skill) throw new Error('Expected an SRD skill.')

    expect(check.dc).toEqual({})
    expect(checkDtoSchema.safeParse(check).success).toBe(false)
    expect(
      checkDtoSchema.safeParse({
        ...check,
        dc: { kind: 'FIXED', value: 13 },
        checks: { skillIds: [skill.id], abilityDefinitionIds: [] }
      }).success
    ).toBe(true)
  })

  it('creates a blank actor relationship escape DC', async () => {
    const dc = createDefaultAuthoringObjectItem(
      findObjectGroup(
        await resolveFixtureNodeRuntime({
          mapId: 'actorRelationshipModule',
          values: { kind: 'ESCAPE_CHECK' }
        }),
        'dc'
      )
    )

    expect(dc).toEqual({})
    expect(checkDcDtoSchema.safeParse(dc).success).toBe(false)
  })
})

function findObjectGroup(
  model: NodeRuntimeResolveResponseDto,
  nodeId: string
): NodeRuntimeObjectGroupNodeDto {
  const node = model.steps
    .flatMap((step) => step.sections.flatMap((section) => section.nodes))
    .find((candidate) => candidate.id === nodeId)
  if (!node || node.kind !== 'GROUP' || node.groupKind !== 'OBJECT')
    throw new Error(`Expected ${nodeId} to be an object group.`)
  return node
}
