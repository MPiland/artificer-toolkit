import type { PathFailedByTierRowAuthored, ResultBlockAuthored } from '#authored'
import { FAILED_SAVE_SELECTION_KIND_OPTIONS, PATH_SELECTION_KIND_OPTIONS } from '#core'
import { buildNodeMap, SYSTEM_FIELD_AUTHORING, type ConditionIfExpr, type NodeMap } from '#utils'
import { RESULT_BRANCH_PART } from './pathParts.js'
import { RESULT_BLOCK_LIST_GROUP } from './resultBlockList.js'

/** How a path picks its result: a failed save may also read how much it failed by. */
export const pathSelectionSource = (isFailedSave: ConditionIfExpr) => ({
  kind: 'INLINE_GROUPS' as const,
  optionGroups: [
    { showIf: { kind: 'AND' as const, expressions: [] }, options: PATH_SELECTION_KIND_OPTIONS },
    { showIf: isFailedSave, options: FAILED_SAVE_SELECTION_KIND_OPTIONS }
  ]
})

/** What every Failed By row says of its margin, whatever results it holds. */
export const FAILED_BY_FIELD = {
  label: 'Failed By (Or More)',
  /** How a row reads by its margin: "Failed by 5 or more". */
  summaryPattern: 'Failed by {failedBy} or more',
  meta: {
    description: 'How far the save fell short of its DC. A roll of 10 against DC 15 failed by 5.',
    constraints: { minimum: 1, maximum: 30 },
    requiredIf: true
  }
} as const

/** The list a failed save's rows are authored in, wherever the save sits. */
export const FAILED_BY_ROW_LIST = {
  label: 'Failed Save Results',
  meta: {
    description:
      'Only the highest row the save failed by applies. Start with a row for 1 or more, and repeat in a higher row anything it should still do.',
    presentation: 'table',
    requiredIf: true
  }
} as const

const failedByTierRow = buildNodeMap<PathFailedByTierRowAuthored>()

/** One row of a failed save read by its margin. `resultBlocks` is the map of the results it holds. */
export const failedByTierRowNodeMap = (
  resultBlocks: () => NodeMap<ResultBlockAuthored>
): NodeMap<PathFailedByTierRowAuthored> =>
  failedByTierRow.define(
    'failedByTierRow',
    ({ map, nodes }) => {
      const { text, number, groupArray } = nodes

      map
        .set('id', text(['id'], 'ID', SYSTEM_FIELD_AUTHORING))
        .set('order', number(['order'], 'Order', { ...SYSTEM_FIELD_AUTHORING, requiredIf: true }))
        .set('failedBy', number(['failedBy'], FAILED_BY_FIELD.label, FAILED_BY_FIELD.meta))
        .set(
          'resultBlocks',
          groupArray(['resultBlocks'], 'Result', resultBlocks, { ...RESULT_BLOCK_LIST_GROUP })
        )
    },
    { part: RESULT_BRANCH_PART, summaryPattern: FAILED_BY_FIELD.summaryPattern }
  )
