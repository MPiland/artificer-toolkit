import { describe, expect, it } from 'vitest'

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

describe('a blank Check Proficiency, which covers every check (RULES-10)', () => {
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
