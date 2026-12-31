import { describe, expect, it } from 'vitest'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { authoredFormFactories } from '#forms/factories/authoredFormFactories'
import { resolveFixtureNodeRuntime } from '#test/nodeRuntimeResolver'
import { getResolvedAuthoringScope } from '../authoring-schema/resolvedAuthoringScope'
import { findScopeNode } from '../canvas/authoringCanvasModel'

/** Whether a new spell's first effect offers its reaction trigger, the effect's action left blank. */
async function offersReactionTrigger(unit: string, invocation: Record<string, unknown>) {
  const values = {
    ...authoredFormFactories.spell.createEmptyValues({ systemId: srdSystemRecord.id }),
    castingTime: { unit },
    effects: [{ id: 'effect', invocation }]
  } as unknown as Record<string, unknown>
  const model = await resolveFixtureNodeRuntime({ mapId: 'spell', values })
  const effects = findScopeNode(model, ['effects'])
  if (effects?.kind !== 'GROUP') throw new Error('The spell has no effects list.')
  const effect = getResolvedAuthoringScope(model, effects.childMapId, 'effects[0]')
  return Boolean(findScopeNode(model, ['invocation', 'reactionTrigger'], effect, 'effects[0]'))
}

describe('a new reaction spell, written from blank', () => {
  it('offers the reaction trigger on an effect that takes the casting time', async () => {
    expect(await offersReactionTrigger('REACTION', { kind: 'ACTION' })).toBe(true)
    expect(await offersReactionTrigger('ACTION', { kind: 'ACTION' })).toBe(false)
  })

  it('goes by the action an effect states for itself', async () => {
    const later = { kind: 'ACTION', activation: { code: 'ACTION' } }
    expect(await offersReactionTrigger('REACTION', later)).toBe(false)
    const check = { kind: 'ACTION', triggerCode: 'CHECK' }
    expect(await offersReactionTrigger('REACTION', check)).toBe(false)
  })
})
