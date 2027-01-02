import { describe, expect, it } from 'vitest'

import { srdBaselineContent } from '@artificer-toolkit/source-data/srd/index.js'
import { fireball } from '@artificer-toolkit/source-data/srd/spells/fireball.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'

import { writeBlankMeanings } from './blankMeanings.js'
import {
  normalizeIngressValues,
  normalizeNodeRuntimeValues,
  resolveNodeRuntime
} from './nodeRuntimeService.js'
import { createSrdNodeRuntimeReader } from '../tests/srdSourceReader.js'

/** A control whose node says what blank means behaves as that value without ever holding it. */

const reader = createSrdNodeRuntimeReader(dnd5eCoreCodeAdapter.lists)

type Json = Record<string, unknown>

/** The record with every damage result's growth rewritten; `undefined` leaves it blank. */
function withGrowth(value: unknown, growth: string | undefined): unknown {
  if (Array.isArray(value)) return value.map((item) => withGrowth(item, growth))
  if (typeof value !== 'object' || value === null) return value
  const entries = Object.entries(value).map(([key, item]) => [key, withGrowth(item, growth)])
  const record = Object.fromEntries(entries) as Json
  if (record.effectKind !== 'DAMAGE') return record
  const { scalingKind, scalingSource, levels, breakpoints, classId, min, max, ...rest } = record
  const unscaled = { ...rest, diceConfig: '8d6' }
  return growth ? { ...unscaled, scalingKind: growth } : unscaled
}

const stated = withGrowth(JSON.parse(JSON.stringify(fireball)), 'NONE') as Json
const blank = withGrowth(stated, undefined) as Json

async function controls(values: Json) {
  const resolved = await resolveNodeRuntime(reader, {
    mapId: 'outcome',
    systemId: srdSystemRecord.id,
    values
  })
  return new Map(
    resolved.steps
      .flatMap((step) => step.sections.flatMap((section) => section.nodes))
      .filter((node) => node.visible)
      .map((node) => [node.path.join('.'), node])
  )
}
describe('blank growth on damage', () => {
  it.each(['DICE', 'FIXED'])('asks for the %s amount as it does for NONE', async (valueKind) => {
    const amount = valueKind === 'DICE' ? 'diceConfig' : 'amount'
    const unset = await controls({ effectKind: 'DAMAGE', valueKind })
    const none = await controls({ effectKind: 'DAMAGE', valueKind, scalingKind: 'NONE' })
    expect(unset.get(amount)).toMatchObject({ required: true })
    expect([...unset.keys()]).toEqual([...none.keys()])
    for (const shown of [unset, none]) {
      const growth = shown.get('scalingKind')
      expect(growth).toMatchObject({ required: false, blankMeans: 'NONE' })
      expect(growth && 'options' in growth && growth.options.map(({ value }) => value)).toEqual([
        'PER_LEVEL',
        'BREAKPOINTS'
      ])
    }
  })

  it('writes NONE into a document on its way to publication, leaving the draft blank', () => {
    expect(blank).not.toEqual(stated)
    const before = structuredClone(blank)
    expect(writeBlankMeanings('spell', blank)).toEqual(stated)
    expect(blank).toEqual(before)
    expect(writeBlankMeanings('spell', stated)).toEqual(stated)
  })

  it('leaves a stored NONE as it is through the editor and ingress normalization', async () => {
    const request = { mapId: 'spell', systemId: srdSystemRecord.id, values: stated }
    const edited = await normalizeNodeRuntimeValues(reader, request)
    expect(edited.clearedPaths).toEqual([])
    expect(edited.values).toEqual(stated)
    expect((await normalizeIngressValues(reader, request)).values).toEqual(stated)
  })
})

/** Scaling is optional wherever it is asked: blank is None, without a None to pick. */
describe('blank scaling outside damage', () => {
  const places: [string, Json, Json?][] = [
    ['charges', { limitKind: 'FIXED_AMOUNT' }],
    ['spellGrant', {}],
    ['senseGrant', {}],
    ['featGrant', {}]
  ]
  const shown = async (mapId: string, values: Json, parentValues?: Json) => {
    const resolved = await resolveNodeRuntime(reader, {
      mapId,
      systemId: srdSystemRecord.id,
      values,
      ...(parentValues ? { parentValues, ancestors: [parentValues] } : {})
    })
    return new Map(
      resolved.steps
        .flatMap((step) => step.sections.flatMap((section) => section.nodes))
        .filter((node) => node.visible)
        .map((node) => [node.path.join('.'), node])
    )
  }

  it.each(places)(
    'reads a blank %s as unscaled, complete as it is',
    async (mapId, base, parent) => {
      const unset = await shown(mapId, base, parent)
      const none = await shown(mapId, { ...base, scalingKind: 'NONE' }, parent)
      expect([...unset.keys()]).toEqual([...none.keys()])
      expect([...unset.values()].map((node) => [node.path.join('.'), node.required])).toEqual(
        [...none.values()].map((node) => [node.path.join('.'), node.required])
      )
      for (const nodes of [unset, none]) {
        const scaling = nodes.get('scalingKind')
        expect(scaling).toMatchObject({ required: false, blankMeans: 'NONE' })
        const options =
          scaling && 'options' in scaling ? scaling.options.map(({ value }) => value) : []
        expect(options.length).toBeGreaterThan(0)
        expect(options).not.toContain('NONE')
      }
    }
  )

  it('writes None for a blank limited use on its way to publication', () => {
    const feature = (charges: Json) => ({ features: [{ id: 'f', charges }] })
    const blankUse = { limitKind: 'FIXED_AMOUNT', amount: 2 }
    expect(writeBlankMeanings('creature', feature(blankUse))).toEqual(
      feature({ ...blankUse, scalingKind: 'NONE' })
    )
  })

  it('does not ask for the scaling of a recurring roll, which is always None', async () => {
    const outcome = { effectKind: 'DAMAGE', valueKind: 'DICE', diceConfig: '2d6' }
    const asked = await shown('actorRelationshipRecurrenceOutcome', outcome)
    expect(asked.get('diceConfig')?.authoring.exposure).toBe('author')
    expect(asked.get('scalingKind')).toMatchObject({
      authoring: { exposure: 'system' },
      required: false
    })
    const hold = (recurringOutcome: Json) => ({
      effectKind: 'ACTOR_RELATIONSHIP',
      recurrence: { outcome: recurringOutcome }
    })
    expect(writeBlankMeanings('outcome', hold(outcome))).toEqual(
      hold({ ...outcome, scalingKind: 'NONE' })
    )
  })
  it('leaves every SRD record as it is stored', () => {
    const kinds: [string, readonly unknown[]][] = [
      ['background', srdBaselineContent.subjects.backgrounds],
      ['class', srdBaselineContent.subjects.classes],
      ['creature', srdBaselineContent.subjects.creatures],
      ['equipment', srdBaselineContent.subjects.equipment],
      ['feat', srdBaselineContent.subjects.feats],
      ['race', srdBaselineContent.subjects.races],
      ['spell', srdBaselineContent.subjects.spells],
      ['vehicle', srdBaselineContent.subjects.vehicles]
    ]
    const changed = kinds.flatMap(([mapId, records]) =>
      records.flatMap((record) => {
        const stored = JSON.parse(JSON.stringify(record)) as Json
        return JSON.stringify(writeBlankMeanings(mapId, stored)) === JSON.stringify(stored)
          ? []
          : [`${mapId} ${String(stored.label)}`]
      })
    )
    expect(changed).toEqual([])
  })

  it.each([
    ['class', 'Barbarian'],
    ['class', 'Warlock'],
    ['race', 'Tiefling'],
    ['race', 'Dwarf'],
    ['feat', 'Grappler']
  ])('resolves the SRD %s %s with nothing cleared', async (mapId, label) => {
    const list = {
      class: srdBaselineContent.subjects.classes,
      race: srdBaselineContent.subjects.races,
      feat: srdBaselineContent.subjects.feats
    }[mapId as 'class' | 'race' | 'feat'] as readonly { label: string }[]
    const values = JSON.parse(JSON.stringify(list.find((record) => record.label === label))) as Json
    const edited = await normalizeNodeRuntimeValues(reader, {
      mapId,
      systemId: srdSystemRecord.id,
      values
    })
    expect(edited.clearedPaths).toEqual([])
    expect(edited.values).toEqual(values)
  })
})

describe('a blank Proficiency, which covers every check (RULES-10)', () => {
  const modifier = (domain: Json): Json => ({
    valueDomainCode: 'ABILITY_CHECK',
    modifierKind: 'MINIMUM_ROLL',
    domain
  })

  it('offers the two proficiencies, can be cleared, and stores nothing when blank', async () => {
    const resolved = await resolveNodeRuntime(reader, {
      mapId: 'modifierGrant',
      systemId: srdSystemRecord.id,
      values: modifier({})
    })
    const choice = resolved.scopes
      .flatMap(({ steps }) => steps.flatMap(({ sections }) => sections))
      .flatMap(({ nodes }) => nodes)
      .find(({ path }) => path.at(-1) === 'proficiency')
    expect(choice).toMatchObject({ visible: true, required: false, blankMeans: '' })
    expect(choice && 'options' in choice && choice.options.map(({ value }) => value)).toEqual([
      'PROFICIENT',
      'NOT_PROFICIENT'
    ])
    expect(writeBlankMeanings('modifierGrant', modifier({}))).toEqual(modifier({}))
  })
})
