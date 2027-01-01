import { describe, expect, it } from 'vitest'

import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import { publishableModifierPairs } from '@artificer-toolkit/schema/grants/modifier'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { createSrdNodeRuntimeReader } from '../tests/srdSourceReader.js'
import { resolveNodeRuntime } from './nodeRuntimeService.js'

const reader = createSrdNodeRuntimeReader(dnd5eCoreCodeAdapter.lists)
const pairs = publishableModifierPairs()
const publishable = (field: 'valueDomainCode' | 'modifierKind') =>
  [...new Set(pairs.map((pair) => pair[field]))].sort()

async function offered(field: string, values: Record<string, unknown>) {
  const model = await resolveNodeRuntime(reader, {
    mapId: 'modifierGrant',
    systemId: srdSystemRecord.id,
    values
  })
  const node = model.steps
    .flatMap((step) => step.sections.flatMap((section) => section.nodes))
    .find((candidate) => candidate.path.join('.') === field)
  if (!node || !('options' in node)) throw new Error(`No ${field} select.`)
  return node.options.map((option) => option.value).sort()
}

describe('modifier choices publication would always refuse', () => {
  it.each(['valueDomainCode', 'modifierKind'] as const)(
    'offers exactly the %s choices that can be published',
    async (field) => {
      expect(await offered(field, {})).toEqual(publishable(field))
    }
  )
})

describe('Feature option restrictions', () => {
  it('offers only the Character, the one context Builder reads', async () => {
    const model = await resolveNodeRuntime(reader, {
      mapId: 'option',
      systemId: srdSystemRecord.id,
      values: { restrictions: { groups: [{ contexts: [{}] }] } }
    })
    const subjects = model.scopes
      .flatMap((scope) => scope.steps.flatMap((step) => step.sections))
      .flatMap((section) => section.nodes)
      .filter((node) => node.path.at(-1) === 'subject')
    expect(
      subjects.map((node) => 'options' in node && node.options.map(({ value }) => value))
    ).toEqual([['CHARACTER']])
  })
})
