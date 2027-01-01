import type { PathFailedByTierRowAuthored, ResultBlockAuthored } from '#authored'
import { FAILED_SAVE_SELECTION_KIND_OPTIONS, PATH_SELECTION_KIND_OPTIONS } from '#core'
import { buildNodeMap, SYSTEM_FIELD_AUTHORING, type ConditionIfExpr, type NodeMap } from '#utils'
import { RESULT_BLOCK_LIST_GROUP } from './resultBlockList.js'

/** How a path picks its result: a failed save may also read how much it failed by. */
export const pathSelectionSource = (isFailedSave: ConditionIfExpr) => ({
  kind: 'INLINE_GROUPS' as const,
  optionGroups: [
    { showIf: { kind: 'AND' as const, expressions: [] }, options: PATH_SELECTION_KIND_OPTIONS },
    { showIf: isFailedSave, options: FAILED_SAVE_SELECTION_KIND_OPTIONS }
  ]
})

const failedByTierRow = buildNodeMap<PathFailedByTierRowAuthored>()

/** One row of a failed save read by its margin. `resultBlocks` is the map of the results it holds. */
export const failedByTierRowNodeMap = (
  resultBlocks: () => NodeMap<ResultBlockAuthored>
): NodeMap<PathFailedByTierRowAuthored> =>
  failedByTierRow.define('failedByTierRow', ({ map, nodes }) => {
    const { text, number, groupArray } = nodes

    map
      .set('id', text(['id'], 'ID', SYSTEM_FIELD_AUTHORING))
      .set('order', number(['order'], 'Order', { ...SYSTEM_FIELD_AUTHORING, requiredIf: true }))
      .set(
        'failedBy',
        number(['failedBy'], 'Failed By (Or More)', {
          description:
            'How far the save fell short of its DC. A roll of 10 against DC 15 failed by 5.',
          constraints: { minimum: 1, maximum: 30 },
          requiredIf: true
        })
      )
      .set(
        'resultBlocks',
        groupArray(['resultBlocks'], 'Result', resultBlocks, { ...RESULT_BLOCK_LIST_GROUP })
      )
  })
