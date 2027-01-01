import { describe, expect, it } from 'vitest'

import { airElemental } from '@artificer-toolkit/source-data/srd/creatures/air-elemental.js'
import { frog } from '@artificer-toolkit/source-data/srd/creatures/frog.js'
import { rat } from '@artificer-toolkit/source-data/srd/creatures/rat.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'

import {
  normalizeIngressValues,
  normalizeNodeRuntimeValues,
  resolveNodeRuntime
} from './nodeRuntimeService.js'
import { createSrdNodeRuntimeReader } from '../tests/srdSourceReader.js'

const reader = createSrdNodeRuntimeReader(dnd5eCoreCodeAdapter.lists)
const request = (values: object) => ({
  mapId: 'creature',
  systemId: srdSystemRecord.id,
  values: { ...values }
})

async function xpNode(values: object) {
  const model = await resolveNodeRuntime(reader, request(values))
  const node = model.steps
    .flatMap((step) => step.sections.flatMap((section) => section.nodes))
    .find(({ id }) => id === 'xp')
  if (node?.kind !== 'INPUT' || node.type !== 'SELECT_NUMBER') throw new Error('No XP select.')
  return { node, clearPaths: model.clearPaths }
}

const blank = (creature: object) => ({ ...creature, xp: undefined })

describe('Creature XP', () => {
  it('is the amount of the challenge rating, shown and never stored', async () => {
    const { node, clearPaths } = await xpNode(airElemental)
    expect(node).toMatchObject({
      visible: true,
      required: false,
      derived: true,
      options: [{ value: '1800', label: '1,800' }]
    })
    expect(clearPaths).toContainEqual(['xp'])

    for (const normalize of [normalizeNodeRuntimeValues, normalizeIngressValues]) {
      const { values } = await normalize(reader, request({ ...airElemental, xp: 7 }))
      expect(values).not.toHaveProperty('xp')
      expect(values).toMatchObject({ challengeRatingId: airElemental.challengeRatingId })
    }
  })

  it('is a blank, required choice where the rating has several amounts', async () => {
    const { node, clearPaths } = await xpNode(blank(rat))
    expect(node).toMatchObject({ visible: true, required: true, derived: false })
    expect(node.options.map(({ value }) => value)).toEqual(['0', '10'])
    expect(clearPaths).not.toContainEqual(['xp'])

    const edited = await normalizeNodeRuntimeValues(reader, request(blank(rat)))
    expect((edited.values as { xp?: number }).xp).toBeUndefined()
    await expect(normalizeIngressValues(reader, request(blank(rat)))).rejects.toMatchObject({
      message: 'Choose XP.',
      path: ['xp']
    })
  })

  it.each([rat, frog])('keeps the amount chosen for $label', async (creature) => {
    const { values } = await normalizeIngressValues(reader, request(creature))
    expect(values).toMatchObject({ xp: creature.xp })
  })

  it('refuses an amount the rating does not offer', async () => {
    await expect(
      normalizeIngressValues(reader, request({ ...rat, xp: 450 }))
    ).rejects.toMatchObject({ path: ['xp'] })
  })

  it('is hidden and cleared with no challenge rating', async () => {
    const unrated = { ...rat, challengeRatingId: undefined }
    expect((await xpNode(unrated)).node).toMatchObject({ visible: false, required: false })
    expect((await normalizeIngressValues(reader, request(unrated))).values).not.toHaveProperty('xp')
  })
})
