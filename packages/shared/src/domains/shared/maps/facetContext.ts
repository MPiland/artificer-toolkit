import { buildNodeMap, type NodeMap } from '#utils'
import type { FacetConditionAuthored, FacetContextAuthored } from '#authored'
import {
  AUTHORING_MODE_KIND_OPTIONS,
  CONTEXT_SELECTION,
  facetPlaceEmptyContext,
  getPredicateOptionsForSubject,
  NODE_SUBJECT_OPTIONS,
  type FacetPlace,
  type NodeSubjectCode
} from '#core'
import { LOGIC_CONDITION_AUTHORING } from './facetLogicAuthoring.js'

/**
 * A context of one of `subjects`: which of them it covers, then the conditions asked of it, once a
 * subject with conditions is picked. They are required where the context alone says nothing in `place`.
 */
export function createFacetContextNodeMap<S extends NodeSubjectCode>(
  mapId: string,
  subjects: readonly S[],
  conditionNodeMap: NodeMap<FacetConditionAuthored>,
  place?: FacetPlace
): NodeMap<FacetContextAuthored<S>> {
  return buildNodeMap<FacetContextAuthored>().define(
    mapId,
    ({ map, nodes, cond, data, logic }) => {
      const { and, not, or } = logic
      const local = cond.local()
      const { selectSingle, selectMulti, groupArray } = nodes
      const { table } = data
      const offered = new Set<NodeSubjectCode>(subjects)
      const selected = (subject: NodeSubjectCode) =>
        ({
          order: 3,
          requiredIf: true,
          hiddenBehavior: 'CLEAR',
          showIf:
            CONTEXT_SELECTION[subject] === 'NAMED'
              ? local.field(['subject']).eq(subject)
              : and([
                  local.field(['subject']).eq(subject),
                  local.field(['authoringModeKind']).eq('SELECTED')
                ])
        }) as const
      const withMode = subjects.filter((subject) => CONTEXT_SELECTION[subject] === 'ALL_OR_NAMED')

      map.set(
        'subject',
        selectSingle(
          ['subject'],
          'Context',
          {
            kind: 'INLINE_OPTIONS',
            options: NODE_SUBJECT_OPTIONS.filter(({ code }) => offered.has(code))
          },
          { order: 1, requiredIf: true }
        )
      )
      if (withMode.length > 0)
        map.set(
          'authoringModeKind',
          selectSingle(
            ['authoringModeKind'],
            'Authoring Mode',
            {
              kind: 'INLINE_OPTIONS',
              options: AUTHORING_MODE_KIND_OPTIONS
            },
            {
              order: 2,
              requiredIf: true,
              hiddenBehavior: 'CLEAR',
              showIf: or([
                ...withMode.map((subject) => local.field(['subject']).eq(subject)),
                and([
                  local.field(['subject']).empty(),
                  not(local.field(['authoringModeKind']).empty())
                ])
              ])
            }
          )
        )
      if (offered.has('SPELL'))
        map.set(
          'spellIds',
          selectMulti(
            ['spellIds'],
            'Spells',
            { kind: 'DATA', relationship: table('spells', { selectColumns: ['id', 'label'] }) },
            selected('SPELL')
          )
        )
      if (offered.has('EQUIPMENT'))
        map.set(
          'equipmentIds',
          selectMulti(
            ['equipmentIds'],
            'Equipment',
            { kind: 'DATA', relationship: table('equipment', { selectColumns: ['id', 'label'] }) },
            selected('EQUIPMENT')
          )
        )
      if (offered.has('RESOURCE'))
        map.set(
          'resourceIds',
          selectMulti(
            ['resourceIds'],
            'Resources',
            {
              kind: 'DATA',
              relationship: table('class_resources', { selectColumns: ['id', 'label'] })
            },
            selected('RESOURCE')
          )
        )
      if (offered.has('SUBCLASS'))
        map.set(
          'subclassIds',
          selectMulti(
            ['subclassIds'],
            'Subclasses',
            {
              kind: 'DATA',
              relationship: table('classes', {
                selectColumns: ['id', 'label'],
                where: (col) => col('category').eq('SUBCLASS')
              })
            },
            selected('SUBCLASS')
          )
        )
      map.set(
        'conditions',
        groupArray(['conditions'], 'Requirements', () => conditionNodeMap, {
          presentation: 'inline',
          order: 100,
          hiddenBehavior: 'CLEAR',
          showIf: or(
            subjects
              .filter((subject) => getPredicateOptionsForSubject(subject, place).length > 0)
              .map((subject) => local.field(['subject']).eq(subject))
          ),
          requiredIf: or(
            subjects.flatMap((subject) => {
              const isSubject = local.field(['subject']).eq(subject)
              switch (place && facetPlaceEmptyContext(place, subject)) {
                case 'NEEDS_CONDITION':
                  return [isSubject]
                case 'READ_WHEN_SELECTED':
                  return [and([isSubject, local.field(['authoringModeKind']).eq('ALL')])]
                default:
                  return []
              }
            })
          ),
          ...LOGIC_CONDITION_AUTHORING
        })
      )
    },
    {
      collection: {
        rowSummary: 'facet-context'
      }
    }
  ) as NodeMap<FacetContextAuthored<S>>
}
