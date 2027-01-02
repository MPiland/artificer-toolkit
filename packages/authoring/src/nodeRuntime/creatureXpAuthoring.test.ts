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

const ratingId = (code: string) =>
  srdSystemRecord.challengeRatings.find((rating) => rating.code === code)!.id
const normalizers = [normalizeNodeRuntimeValues, normalizeIngressValues]

describe('Creature XP', () => {
  it('is filled in from the challenge rating, and that amount is never stored', async () => {
    const { node, clearPaths } = await xpNode(airElemental)
    expect(node).toMatchObject({
      visible: true,
      required: false,
      overridableDefault: true,
      options: [{ value: '1800', label: '1,800' }]
    })
    expect(clearPaths).not.toContainEqual(['xp'])

    for (const normalize of normalizers) {
      const { values } = await normalize(reader, request({ ...airElemental, xp: 1800 }))
      expect(values).not.toHaveProperty('xp')
      expect(values).toMatchObject({ challengeRatingId: airElemental.challengeRatingId })
    }
  })

  it.each([
    { creature: airElemental, xp: 2000 },
    { creature: airElemental, xp: 0 },
    { creature: rat, xp: 450 }
  ])('keeps the $xp XP its author typed for $creature.label', async ({ creature, xp }) => {
    for (const normalize of normalizers)
      expect((await normalize(reader, request({ ...creature, xp }))).values).toMatchObject({ xp })
  })

  it('is blank and required where the rating has several amounts, and offers them', async () => {
    const { node, clearPaths } = await xpNode(blank(rat))
    expect(node).toMatchObject({ visible: true, required: true, overridableDefault: true })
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

  it('loses an amount its author typed when the rating changes, and only then', async () => {
    const before = { ...airElemental, xp: 2000 }
    const edit = (change: object) =>
      normalizeNodeRuntimeValues(reader, {
        ...request({ ...before, ...change }),
        previousValues: before
      })
    expect(await edit({ challengeRatingId: ratingId('CR_6') })).toMatchObject({
      clearedPaths: [['xp']],
      clearedLabels: ['XP']
    })
    expect(await edit({ hitPoints: 12 })).toMatchObject({
      clearedPaths: [],
      values: { xp: 2000 }
    })
  })

  it('is hidden and cleared with no challenge rating', async () => {
    const unrated = { ...rat, challengeRatingId: undefined }
    expect((await xpNode(unrated)).node).toMatchObject({ visible: false, required: false })
    expect((await normalizeIngressValues(reader, request(unrated))).values).not.toHaveProperty('xp')
  })
})
