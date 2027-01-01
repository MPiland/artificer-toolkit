import { describe, expect, it } from 'vitest'

import { dnd5eCoreCodeAdapter } from '@artificer-toolkit/rules-runtime/systems/dnd5e/coreCodes'
import {
  SAMPLE_SUBCLASS_ID,
  sampleFacet
} from '@artificer-toolkit/rules-runtime/testing/facetConditionSamples'
import {
  FACET_PLACES,
  facetPlaceIssues,
  facetPlaceMapIds,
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

/** The visible choices of a place's form for one context, each with the codes it offers. */
async function choices(place: FormPlace, subject?: NodeSubjectCode, predicateCode?: PredicateCode) {
  const model = await resolveNodeRuntime(reader, {
    mapId: facetPlaceMapIds(place).facet,
    systemId: srdSystemRecord.id,
    values: subject
      ? contextOf(subject, predicateCode)
      : { groups: [{ contexts: [{ conditions: [] }] }] }
  })
  return new Map(
    model.scopes
      .flatMap(({ steps }) => steps.flatMap(({ sections }) => sections))
      .flatMap(({ nodes }) => nodes)
      .flatMap((node) =>
        node.visible && 'options' in node
          ? [[String(node.path.at(-1)), node.options.map(({ value }) => value)] as const]
          : []
      )
  )
}

const codes = (options: readonly { code: string }[]) => options.map(({ code }) => code).sort()

describe.each(places)('the restriction form of %s', (place) => {
  const subjects: readonly NodeSubjectCode[] = FACET_PLACES[place].subjects

  it('offers exactly the contexts publication accepts', async () => {
    expect([...((await choices(place)).get('subject') ?? [])].sort()).toEqual([...subjects].sort())
    expect(
      NODE_SUBJECT_OPTIONS.map(({ code }) => code)
        .filter((subject) => facetPlaceIssues(place, sampleFacet(subject)).length === 0)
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
