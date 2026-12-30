import { EFFECT_KIND } from '#core'
import { DURATION_NODE_MAP } from '../../shared/maps/index.js'
import type { NodeLocalCollectionSource } from '../../../utils/nodeDefinition.js'
import type { OutcomeNodeMapApi } from './path.js'

/**
 * Names the condition another one ends with, offered by name from the conditions beside it. A failure
 * margin rider names its failure band's, which sits on the block or on the follow-up save's failure.
 */
export function endsWithConditionSource({
  table
}: OutcomeNodeMapApi['data']): NodeLocalCollectionSource {
  return {
    kind: 'LOCAL_COLLECTION',
    up: 1,
    rootCollectionPath: ['outcomes'],
    fallbackCollectionPath: ['onFailure', 'outcomes'],
    valuePath: ['id'],
    labelPath: ['conditionId'],
    labelSource: {
      kind: 'DATA',
      relationship: table('condition_types', { selectColumns: ['id', 'label', 'description'] })
    },
    omitSelf: true,
    preserveUnknownOptions: true
  }
}

/** The fields only a CONDITION outcome has beyond its condition: its source and its own timing (D172). */
export function registerConditionOutcomeFields(
  map: OutcomeNodeMapApi['map'],
  nodes: OutcomeNodeMapApi['nodes'],
  cond: OutcomeNodeMapApi['cond'],
  logic: OutcomeNodeMapApi['logic'],
  data: OutcomeNodeMapApi['data']
) {
  const { selectSingle, toggle, groupObject } = nodes
  const local = cond.local()
  const isCondition = local.field(['effectKind']).eq(EFFECT_KIND.CONDITION)
  map
    .set(
      'recordsSource',
      toggle(['recordsSource'], 'The Acting Creature Is Its Source', { showIf: isCondition })
    )
    .set(
      'fleesSource',
      toggle(['fleesSource'], 'The Holder Must Dash Away From Its Source', {
        showIf: logic.and([isCondition, local.field(['recordsSource']).eq(true)]),
        hiddenBehavior: 'CLEAR'
      })
    )
    .set(
      'duration',
      groupObject(['duration'], 'Duration', () => DURATION_NODE_MAP, {
        presentation: 'inline',
        showIf: isCondition,
        hiddenBehavior: 'CLEAR'
      })
    )
    .set(
      'endsWithOutcomeId',
      selectSingle(['endsWithOutcomeId'], 'Ends With Condition', endsWithConditionSource(data), {
        showIf: isCondition,
        hiddenBehavior: 'CLEAR'
      })
    )
}
