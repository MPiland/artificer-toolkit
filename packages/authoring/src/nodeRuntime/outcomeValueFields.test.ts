import { describe, expect, it } from 'vitest'

import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { resolveNodeRuntime } from './nodeRuntimeService.js'
import { createNodeRuntimeSourceReader } from './systemSourceRows.js'

/** A damage or heal asks for its value as soon as the amount type says which, unless a table holds it. */

const reader = createNodeRuntimeSourceReader({
  coreCodes: dnd5eCoreCodeAdapter.lists,
  system: srdSystemRecord,
  readAuthoredRows: () => [],
  readReusableDefinitions: async () => []
})

async function askedFor(values: Record<string, unknown>) {
  const resolved = await resolveNodeRuntime(reader, {
    mapId: 'outcome',
    systemId: srdSystemRecord.id,
    values
  })
  return resolved.steps
    .flatMap((step) => step.sections)
    .flatMap((section) => section.nodes)
    .filter((node) => node.visible && ['amount', 'diceConfig'].includes(node.path.join('.')))
    .map((node) => ({ path: node.path.join('.'), required: node.required }))
}

describe.each(['DAMAGE', 'HEAL'])('the value a %s asks for', (effectKind) => {
  it.each([
    ['FIXED', 'amount'],
    ['DICE', 'diceConfig']
  ])('asks for a %s value before scaling is chosen, and not beside a table', async (kind, path) => {
    const outcome = { effectKind, valueKind: kind }
    const asked = [{ path, required: true }]

    expect(await askedFor(outcome)).toEqual(asked)
    expect(await askedFor({ ...outcome, scalingKind: 'NONE' })).toEqual(asked)
    expect(await askedFor({ ...outcome, scalingKind: 'PER_LEVEL' })).toEqual([])
    expect(await askedFor({ ...outcome, scalingKind: 'BREAKPOINTS' })).toEqual([])
  })
})
