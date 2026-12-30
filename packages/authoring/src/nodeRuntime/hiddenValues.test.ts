import { describe, expect, it } from 'vitest'

import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import { srdBaselineContent } from '@artificer-toolkit/source-data/srd/index.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { resolveNodeRuntime } from './nodeRuntimeService.js'
import { createSrdNodeRuntimeReader } from '../tests/srdSourceReader.js'

/**
 * A field the node maps hide is one an author cannot see or change, so no SRD record may hold a
 * value in one. A value there means the field's condition is wrong or the record is.
 */

/** Fields that may hold a value while hidden, each with why. */
const ALLOWED: Readonly<Record<string, string>> = {
  'charges.scalingKind':
    'Every limit kind but a fixed amount carries NONE because the publish schema asks for it; the compiler writes NONE itself and never reads it.'
}

const subjects = {
  background: srdBaselineContent.subjects.backgrounds,
  class: srdBaselineContent.subjects.classes,
  creature: srdBaselineContent.subjects.creatures,
  equipment: srdBaselineContent.subjects.equipment,
  feat: srdBaselineContent.subjects.feats,
  race: srdBaselineContent.subjects.races,
  spell: srdBaselineContent.subjects.spells,
  vehicle: srdBaselineContent.subjects.vehicles
}

const reader = createSrdNodeRuntimeReader(dnd5eCoreCodeAdapter.lists)

type Path = readonly (string | number)[]

function valueAt(source: unknown, path: Path): unknown {
  return path.reduce<unknown>(
    (value, segment) =>
      typeof value === 'object' && value !== null
        ? (value as Record<string | number, unknown>)[segment]
        : undefined,
    source
  )
}

const holdsSomething = (value: unknown): boolean =>
  value !== undefined &&
  value !== null &&
  value !== '' &&
  (typeof value !== 'object' || Object.values(value).some(holdsSomething))

async function shown(mapId: string, values: Record<string, unknown>) {
  const model = await resolveNodeRuntime(reader, { mapId, systemId: srdSystemRecord.id, values })
  return new Set(
    [{ ...model, path: [] as Path }, ...model.scopes].flatMap((scope) =>
      scope.steps
        .flatMap((step) => step.sections.flatMap((section) => section.nodes))
        .filter((node) => node.visible)
        .map((node) => [...scope.path, ...node.path].join('.'))
    )
  )
}

describe('fields a record can hold are shown', () => {
  it.each(['DAMAGE_INTERCEPTION', 'DELEGATED_ATTACK', 'END_EVENT_EXEMPTION', 'INCOMING_DAMAGE'])(
    'shows the value of a %s modifier',
    async (valueDomainCode) => {
      const values = { modifierKind: 'ENABLE', valueDomainCode, payload: {} }
      expect(await shown('modifierGrant', values)).toContain('payload')
    }
  )

  it('shows which effect grants a granted action option', async () => {
    const values = { modifierKind: 'ENABLE', valueDomainCode: 'GRANTED_ACTION_OPTION', domain: {} }
    expect(await shown('modifierGrant', values)).toContain('domain.grantedByEffectId')
  })

  it.each(['feature', 'option'])(
    'shows the charges a %s holds without the Limited Use attribute',
    async (mapId) => {
      const values = { charges: { limitKind: 'FIXED_AMOUNT', scalingKind: 'NONE', amount: 6 } }
      expect(await shown(mapId, values)).toContain('charges.amount')
      expect(await shown(mapId, {})).not.toContain('charges')
    }
  )

  it.each(['HEAL', 'DAMAGE'])(
    'asks which level a per-level %s pool counts',
    async (effectKind) => {
      const values = {
        effectKind,
        valueKind: 'POOL',
        scalingKind: 'PER_LEVEL',
        scalingSource: 'CLASS_LEVEL'
      }
      const fields = await shown('outcome', values)
      expect(fields).toContain('scalingSource')
      expect(fields).toContain('classId')
    }
  )
})

describe('values the node maps hide', () => {
  it('finds none in an SRD record', { timeout: 900_000 }, async () => {
    const hidden = new Map<string, string>()

    for (const [mapId, records] of Object.entries(subjects))
      for (const subject of records) {
        const record = JSON.parse(JSON.stringify(subject)) as Record<string, unknown>
        const model = await resolveNodeRuntime(reader, {
          mapId,
          systemId: srdSystemRecord.id,
          values: record
        })
        for (const scope of [{ ...model, path: [] as Path }, ...model.scopes]) {
          const nodes = scope.steps.flatMap((step) =>
            step.sections.flatMap((section) => section.nodes)
          )
          const shown = new Set(
            nodes.filter((node) => node.visible).map((node) => node.path.join('.'))
          )
          for (const node of nodes) {
            if (node.visible || node.authoring.exposure === 'system') continue
            if (shown.has(node.path.join('.'))) continue
            const value = valueAt(record, [...scope.path, ...node.path])
            if (!holdsSomething(value)) continue
            const field = `${scope.mapId}.${node.path.join('.')}`
            if (ALLOWED[field] || hidden.has(field)) continue
            hidden.set(
              field,
              `${String(subject.label)} ${scope.path.join('.')} = ${JSON.stringify(value)?.slice(0, 160)}`
            )
          }
        }
      }

    expect(Object.fromEntries([...hidden].sort())).toEqual({})
  })
})
