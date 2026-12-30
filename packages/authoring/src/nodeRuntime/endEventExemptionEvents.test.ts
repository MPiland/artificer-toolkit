import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { describe, expect, it } from 'vitest'

import { createSrdNodeRuntimeReader } from '../tests/srdSourceReader.js'
import { normalizeNodeRuntimeValues, resolveNodeRuntime } from './nodeRuntimeService.js'

const reader = createSrdNodeRuntimeReader(dnd5eCoreCodeAdapter.lists)
const stored = {
  modifierKind: 'ENABLE',
  valueDomainCode: 'END_EVENT_EXEMPTION',
  selectionKind: 'GRANTED',
  payload: { events: ['ON_IDLE_TURN', 'ON_ATTACKED'], effectIds: ['rage'] }
}

describe('the events an effect can be kept through', () => {
  it('offers only the one the table honors', async () => {
    const resolved = await resolveNodeRuntime(reader, {
      mapId: 'modifierGrant',
      systemId: srdSystemRecord.id,
      values: stored
    })
    const events = [resolved, ...resolved.scopes]
      .flatMap((scope) => scope.steps)
      .flatMap((step) => step.sections.flatMap((section) => section.nodes))
      .find((node) => node.path.at(-1) === 'events')

    expect(events && 'options' in events && events.options.map(({ value }) => value)).toEqual([
      'ON_IDLE_TURN'
    ])
  })

  it('keeps a stored event it no longer offers', async () => {
    const { values } = await normalizeNodeRuntimeValues(reader, {
      mapId: 'modifierGrant',
      systemId: srdSystemRecord.id,
      values: stored
    })

    expect(values).toMatchObject({ payload: { events: ['ON_IDLE_TURN', 'ON_ATTACKED'] } })
  })
})
