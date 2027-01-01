import { describe, expect, it } from 'vitest'

import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import {
  SAMPLE_SUBCLASS_ID,
  sampleFacet
} from '@artificer-toolkit/rules-runtime/testing/facetConditionSamples'
import {
  facetPlaceEmptyContext,
  facetPlaceIssues,
  facetPlaceMapIds,
  facetPlaceSubjects,
  getPredicateOptionsForSubject,
  NODE_SUBJECT_OPTIONS,
  PREDICATE_OPTIONS,
  type NodeSubjectCode,
  type PredicateCode
} from '@artificer-toolkit/shared/core'
import { FACET_PLACE_NODE_MAPS } from '@artificer-toolkit/shared/maps'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { createSrdNodeRuntimeReader } from '../tests/srdSourceReader.js'
import { resolveNodeRuntime } from './nodeRuntimeService.js'

/**
 * Each place's restriction form offers exactly what publication accepts there, and every offered
 * condition can be filled in: each of its choices has options (RULES-10).
 */

type FormPlace = keyof typeof FACET_PLACE_NODE_MAPS
const places = Object.keys(FACET_PLACE_NODE_MAPS) as FormPlace[]
const reader = createSrdNodeRuntimeReader(dnd5eCoreCodeAdapter.lists)

/** The sample facet, of a chosen subclass where its subject is one: a specialization is one of its own. */
function contextOf(subject: NodeSubjectCode, predicateCode?: PredicateCode) {
  const facet = JSON.parse(JSON.stringify(sampleFacet(subject, predicateCode))) as {
    groups: { contexts: Record<string, unknown>[] }[]
  }
  const context = facet.groups[0]!.contexts[0]!
  if (subject === 'SUBCLASS')
    Object.assign(context, { authoringModeKind: 'SELECTED', subclassIds: [SAMPLE_SUBCLASS_ID] })
  context.conditions ??= [{ kind: 'PREDICATE' }]
  return facet
}

/** A place's visible fields for one context. */
async function visibleNodes(place: FormPlace, values: Record<string, unknown>) {
  const model = await resolveNodeRuntime(reader, {
    mapId: facetPlaceMapIds(place).facet,
    systemId: srdSystemRecord.id,
    values
  })
  return model.scopes
    .flatMap(({ steps }) => steps.flatMap(({ sections }) => sections))
    .flatMap(({ nodes }) => nodes)
    .filter(({ visible }) => visible)
}

const BLANK_CONTEXT = { groups: [{ contexts: [{ conditions: [] }] }] }

/** The visible choices of a place's form for one context, each with the codes it offers. */
async function choices(place: FormPlace, subject?: NodeSubjectCode, predicateCode?: PredicateCode) {
  const nodes = await visibleNodes(
    place,
    subject ? contextOf(subject, predicateCode) : BLANK_CONTEXT
  )
  return new Map(
    nodes.flatMap((node) =>
      'options' in node
        ? [[String(node.path.at(-1)), node.options.map(({ value }) => value)] as const]
        : []
    )
  )
}

/** The Conditions list of a place's form for a context with none yet, if it shows one. */
async function conditionList(place: FormPlace, context: object) {
  const nodes = await visibleNodes(place, {
    groups: [{ contexts: [{ ...context, conditions: [] }] }]
  })
  return nodes.find(({ path }) => path.at(-1) === 'conditions')
}

const codes = (options: readonly { code: string }[]) => options.map(({ code }) => code).sort()

describe.each(places)('the restriction form of %s', (place) => {
  const subjects: readonly NodeSubjectCode[] = facetPlaceSubjects(place)

  it('offers exactly the contexts publication accepts', async () => {
    expect([...((await choices(place)).get('subject') ?? [])].sort()).toEqual([...subjects].sort())
    expect(
      NODE_SUBJECT_OPTIONS.map(({ code }) => code)
        .filter((subject) => facetPlaceEmptyContext(place, subject) !== undefined)
        .sort()
    ).toEqual([...subjects].sort())
  })

  it.each(subjects)(
    'offers exactly the conditions publication accepts of a %s',
    async (subject) => {
      const offered = codes(getPredicateOptionsForSubject(subject, place))
      expect([...((await choices(place, subject)).get('predicateCode') ?? [])].sort()).toEqual(
        offered
      )
      expect(
        codes(
          PREDICATE_OPTIONS.filter(
            ({ code }) => facetPlaceIssues(place, sampleFacet(subject, code)).length === 0
          )
        )
      ).toEqual(offered)
    }
  )

  it('shows no conditions until a context with some is picked', async () => {
    expect(await conditionList(place, {})).toBeUndefined()
    for (const subject of subjects)
      expect(Boolean(await conditionList(place, { subject })), subject).toBe(
        getPredicateOptionsForSubject(subject, place).length > 0
      )
  })

  it.each(
    subjects.flatMap((subject) =>
      (['ALL', 'SELECTED'] as const).map((mode) => [subject, mode] as const)
    )
  )(
    'asks for a condition of a %s context covering %s exactly where publication does',
    async (subject, authoringModeKind) => {
      const refused =
        facetPlaceIssues(place, {
          groups: [{ contexts: [{ subject, authoringModeKind, conditions: [] }] }]
        }).length > 0
      const list = await conditionList(place, { subject, authoringModeKind })
      // A context with no conditions to offer (Resource) is narrowed by what it names alone.
      if (list) expect(list.required).toBe(refused)
    }
  )

  it.each(
    subjects.flatMap((subject) =>
      getPredicateOptionsForSubject(subject, place).map(({ code }) => [subject, code] as const)
    )
  )('gives every choice of %s %s something to choose', async (subject, code) => {
    const empty = [...(await choices(place, subject, code))].flatMap(([field, options]) =>
      options.length === 0 ? [field] : []
    )
    expect(empty).toEqual([])
  })
})
