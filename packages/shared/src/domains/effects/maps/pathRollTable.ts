import type { EffectPathAuthored } from '#authored'
import { PATH_ROLL_TABLE_KIND_OPTIONS } from '#core'
import { buildNodeMap } from '#utils'
import type { AllUnionFields } from 'type-fest'
import { PLAIN_DICE_LIMITS } from '../../rolls/boundedDice.js'
import { inlineOptions } from './inlineOptions.js'

const pathRollTable =
  buildNodeMap<
    Pick<AllUnionFields<EffectPathAuthored>, 'selectionKind' | 'dieConfig' | 'rollTableKind'>
  >()

/** What a path that rolls on a table states beside its rows. */
export const PATH_ROLL_TABLE_NODE_MAP = pathRollTable.define(
  'pathRollTable',
  ({ map, nodes, cond }) => {
    const rollsOnTable = cond.local().field(['selectionKind']).eq('ROLL_TABLE')
    map
      .set(
        'dieConfig',
        nodes.text(['dieConfig'], 'Dice', {
          constraints: { format: 'DICE', dice: PLAIN_DICE_LIMITS },
          requiredIf: true,
          showIf: rollsOnTable
        })
      )
      .set(
        'rollTableKind',
        nodes.selectSingle(
          ['rollTableKind'],
          'Match Rolls By',
          inlineOptions(PATH_ROLL_TABLE_KIND_OPTIONS),
          { requiredIf: true, showIf: rollsOnTable }
        )
      )
  }
)
