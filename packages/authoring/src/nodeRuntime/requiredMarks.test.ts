import { readdirSync, readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

import { parsePublicationDocument } from '@artificer-toolkit/rules-runtime/authoredPublicationRead'
import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import {
  FACET_PLACE_CODES,
  facetPlaceMapIds,
  OUTCOME_BONUS_PLACE_CODES,
  outcomeBonusMapId
} from '@artificer-toolkit/shared/core'
import { srdBaselineContent } from '@artificer-toolkit/source-data/srd/index.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { listRuntimeNodeMapIds } from './mapRegistry.js'
import { resolveNodeRuntime } from './nodeRuntimeService.js'
import { createSrdNodeRuntimeReader } from '../tests/srdSourceReader.js'

/**
 * Drift test between the node maps' required marks and the publish schemas, over the SRD: a shown
 * field that activation refuses blank is marked required. It checks only that direction.
 */

/** The node map folders held to the rule. Add `effects` or `features` here to cover them. */
const COVERED_DOMAINS = ['subjects', 'grants', 'shared', 'effects']

/**
 * Fields the form fills when it creates the object, so an author is never asked for them
 * (`authoringNodeDefaults.ts`). Every object's `id` and `order` are stamped the same way, and
 * fields the node map marks as system are excluded without a listing.
 */
const STAMPED_BY_THE_FORM = new Set([
  // A modifier's domain starts as an empty group; the fields inside it carry the marks.
  'modifierGrant.domain',
  // Grants and grant levels start as "All".
  'proficiencyGrant.authoringModeKind',
  'senseGrant.authoringModeKind',
  'spellGrant.authoringModeKind',
  'spellGrantLevel.authoringModeKind',
  // A new level takes its position as its number.
  'spellGrantLevel.level',
  // A new spell progression counts character levels.
  'spellGrantProgression.scalingSource'
])
/** Fields the form starts as empty text, which activation accepts. */
const STARTS_AS_EMPTY_TEXT = new Set([
  'authoredDetail.description',
  'authoredDetail.label',
  'backgroundDetail.description',
  'backgroundDetail.label',
  'classResource.label',
  'classSpecialization.label',
  'classStartingGold.currencyId',
  'contains.equipmentId',
  'cost.currencyId',
  'creature.creatureTypeId',
  'equipment.description',
  'equipment.rarityId',
  'feat.description',
  'raceAncestry.label',
  'raceAncestryOption.description',
  'raceAncestryOption.label',
  'raceDetail.description',
  'raceDetail.label',
  'rolledDiceScaling.classId',
  'spell.description',
  'spell.magicSchoolId'
])
/**
 * A path needs its restrictions only where they are all that tells it from another path. A failed
 * save's condition needs its own duration only while it holds End On events, and the form clears
 * those when the duration goes.
 */
const NEEDED_BY_SOME_ONLY = new Set(['effectPath.restrictions', 'failedSaveOutcome.duration'])
const STAMPED_ON_EVERY_OBJECT = new Set(['id', 'order'])

const subjects = {
  BACKGROUND: ['background', srdBaselineContent.subjects.backgrounds],
  CLASS: ['class', srdBaselineContent.subjects.classes],
  CREATURE: ['creature', srdBaselineContent.subjects.creatures],
  EQUIPMENT: ['equipment', srdBaselineContent.subjects.equipment],
  FEAT: ['feat', srdBaselineContent.subjects.feats],
  RACE: ['race', srdBaselineContent.subjects.races],
  SPELL: ['spell', srdBaselineContent.subjects.spells],
  VEHICLE: ['vehicle', srdBaselineContent.subjects.vehicles]
} as const

const reader = createSrdNodeRuntimeReader(dnd5eCoreCodeAdapter.lists)

type Path = readonly (string | number)[]
type SubjectKind = Parameters<typeof parsePublicationDocument>[0]

/** A scaled value's factory also declares the map of its breakpoint rows. */
function mapIdsDeclaredIn(domain: string): string[] {
  const folder = new URL(`../../../shared/src/domains/${domain}/maps/`, import.meta.url)
  // One factory builds the restriction maps and one the bonus rows: their ids come from the registry of places.
  const placeMapIds =
    domain === 'shared'
      ? [
          ...OUTCOME_BONUS_PLACE_CODES.map(outcomeBonusMapId),
          ...FACET_PLACE_CODES.flatMap((place) => Object.values(facetPlaceMapIds(place))),
          'characterFacet',
          'characterFacetGroup',
          'characterFacetContext'
        ]
      : []
  const literal = readdirSync(folder).flatMap((file) =>
    Array.from(
      readFileSync(new URL(file, folder), 'utf8').matchAll(
        /(?:[Dd]efine\w*|create\w*NodeMap)\(\s*'(\w+)'/g
      ),
      (match) => [match[1]!, `${match[1]}Breakpoint`]
    ).flat()
  )
  return [...literal, ...placeMapIds]
}

function valueAt(source: unknown, path: Path): unknown {
  return path.reduce<unknown>(
    (value, segment) =>
      typeof value === 'object' && value !== null
        ? (value as Record<string | number, unknown>)[segment]
        : undefined,
    source
  )
}

/** The codes an object states, which are what select its schema branch and its visible fields. */
function codesOf(value: unknown) {
  if (typeof value !== 'object' || value === null) return ''
  return Object.entries(value)
    .map(([key, entry]) =>
      [entry]
        .flat()
        .every((item) => typeof item === 'string' && /^[A-Z][A-Z0-9_]*$/.test(item as string))
        ? `${key}=${[entry].flat().join('+')}`
        : key
    )
    .sort()
    .join(',')
}

function shapeOf(record: unknown, path: Path) {
  return path
    .map((segment, index) => {
      const step = typeof segment === 'number' ? '[]' : segment
      return `${step}{${codesOf(valueAt(record, path.slice(0, index + 1)))}}`
    })
    .join('.')
}

function* objectShapes(value: unknown, path: string): Generator<string> {
  if (typeof value !== 'object' || value === null) return
  if (!Array.isArray(value)) yield `${path}{${codesOf(value)}}`
  for (const [key, entry] of Object.entries(value)) {
    yield* objectShapes(entry, `${path}.${Array.isArray(value) ? '[]' : key}`)
  }
}

function without(record: unknown, path: Path, replacement: unknown) {
  const copy = structuredClone(record)
  const owner = valueAt(copy, path.slice(0, -1)) as Record<string | number, unknown>
  const key = path.at(-1)!
  if (replacement === undefined) delete owner[key]
  else owner[key] = replacement
  return copy
}

/** Whether activation refuses every way an author leaves the field blank. */
function refusedWhenBlank(subjectKind: SubjectKind, record: unknown, path: Path) {
  // An untouched field is absent. A list or a group may also have been opened and left empty.
  const value = valueAt(record, path)
  const emptied = Array.isArray(value) ? [[]] : typeof value === 'object' ? [{}] : []
  const blanks = [undefined, ...emptied]
  return blanks.every((blank) => {
    try {
      parsePublicationDocument(subjectKind, without(record, path, blank))
      return false
    } catch {
      return true
    }
  })
}

describe('required marks in the node maps', () => {
  it('declares every registered map in a node map folder', () => {
    const declared = new Set(['effects', 'features', ...COVERED_DOMAINS].flatMap(mapIdsDeclaredIn))
    expect(listRuntimeNodeMapIds().filter((mapId) => !declared.has(mapId))).toEqual([])
  })

  it(
    'marks every shown field that activation needs as required',
    { timeout: 900_000 },
    async () => {
      const covered = new Set(COVERED_DOMAINS.flatMap(mapIdsDeclaredIn))
      const seenShapes = new Set<string>()
      const seenFields = new Set<string>()
      const unmarked = new Set<string>()

      for (const [subjectKind, [mapId, records]] of Object.entries(subjects)) {
        for (const subject of records) {
          const record = JSON.parse(JSON.stringify(subject)) as Record<string, unknown>
          const fresh = [...objectShapes(record, mapId)].filter((shape) => !seenShapes.has(shape))
          if (fresh.length === 0) continue
          fresh.forEach((shape) => seenShapes.add(shape))

          const model = await resolveNodeRuntime(reader, {
            mapId,
            systemId: srdSystemRecord.id,
            values: record
          })
          for (const scope of [{ ...model, path: [] as Path }, ...model.scopes]) {
            if (!covered.has(scope.mapId) || typeof valueAt(record, scope.path) !== 'object') {
              continue
            }
            const nodes = scope.steps.flatMap((step) =>
              step.sections.flatMap((section) => section.nodes)
            )
            for (const node of nodes) {
              const field = `${scope.mapId}.${node.path.join('.')}`
              if (!node.visible || node.authoring.exposure === 'system') continue
              if (('type' in node && node.type === 'TOGGLE') || STAMPED_BY_THE_FORM.has(field))
                continue
              if (STARTS_AS_EMPTY_TEXT.has(field)) continue
              // The form writes what a blank means before it publishes.
              if ('blankMeans' in node && node.blankMeans) continue
              if (NEEDED_BY_SOME_ONLY.has(field)) continue
              if (STAMPED_ON_EVERY_OBJECT.has(String(node.path.at(-1)))) continue

              const path = [...scope.path, ...node.path]
              const shape = `${mapId}|${shapeOf(record, scope.path)}|${field}`
              if (node.required || seenFields.has(shape)) continue
              seenFields.add(shape)
              if (valueAt(record, path.slice(0, -1)) === undefined) continue

              // A stored null is already blank: the form writes it for a field left empty.
              if ((valueAt(record, path) ?? null) === null) continue
              const kind = subjectKind as SubjectKind
              if (refusedWhenBlank(kind, record, path)) unmarked.add(field)
            }
          }
        }
      }

      expect([...unmarked].sort()).toEqual([])
    }
  )

  /** The other direction: an SRD record publishes, so a field it leaves blank is not required. */
  it('marks no field required that an SRD record leaves blank', { timeout: 900_000 }, async () => {
    const marked = new Map<string, string>()

    for (const [, [mapId, records]] of Object.entries(subjects)) {
      for (const subject of records) {
        const record = JSON.parse(JSON.stringify(subject)) as Record<string, unknown>
        const model = await resolveNodeRuntime(reader, {
          mapId,
          systemId: srdSystemRecord.id,
          values: record
        })
        for (const scope of [{ ...model, path: [] as Path }, ...model.scopes]) {
          if (typeof valueAt(record, scope.path) !== 'object') continue
          for (const node of scope.steps.flatMap((step) =>
            step.sections.flatMap((section) => section.nodes)
          )) {
            if (!node.visible || !node.required || node.authoring.exposure === 'system') continue
            const value = valueAt(record, [...scope.path, ...node.path])
            const blank =
              value === undefined ||
              value === null ||
              value === '' ||
              (typeof value === 'object' && Object.keys(value).length === 0)
            const field = `${scope.mapId}.${node.path.join('.')}`
            if (blank) {
              marked.set(
                field,
                `${String(subject.label)} ${scope.path.join('.')} = ${JSON.stringify(value)}`
              )
            }
          }
        }
      }
    }

    expect(Object.fromEntries([...marked].sort())).toEqual({})
  })
})
