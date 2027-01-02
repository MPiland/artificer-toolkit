import { EFFECT_KIND, type ModifierRolledDieAuthored } from '#core'
import { buildNodeMap } from '#utils'
import { ROLLED_DICE_SCALING_NODE_MAP } from '../../grants/maps/modifierPayloadParts.js'
import { ROLLED_DICE_LIMITS } from '../../rolls/rolledDice.js'
import type { OutcomeNodeMapApi } from './path.js'

/** The die a reaction rolls against the roll it answers. It always subtracts, so no field asks. */
const TRIGGERING_ROLL_DIE_NODE_MAP = buildNodeMap<ModifierRolledDieAuthored>().define(
  'triggeringRollDie',
  ({ map, nodes }) => {
    const { text, groupObject } = nodes

    map
      .set(
        'diceConfig',
        text(['diceConfig'], 'Dice', {
          constraints: { format: 'DICE', dice: ROLLED_DICE_LIMITS },
          requiredIf: true
        })
      )
      .set(
        'diceScaling',
        groupObject(
          ['diceScaling'],
          'Dice Grow With Granter Level',
          () => ROLLED_DICE_SCALING_NODE_MAP,
          { presentation: 'inline' }
        )
      )
  }
)

/** The field only a SUBTRACT_FROM_TRIGGERING_ROLL outcome has: the die it subtracts (D219). */
export function registerTriggeringRollDieOutcomeFields(
  map: OutcomeNodeMapApi['map'],
  nodes: OutcomeNodeMapApi['nodes'],
  cond: OutcomeNodeMapApi['cond']
) {
  map.set(
    'die',
    nodes.groupObject(['die'], 'Die', () => TRIGGERING_ROLL_DIE_NODE_MAP, {
      presentation: 'inline',
      requiredIf: true,
      showIf: cond.local().field(['effectKind']).eq(EFFECT_KIND.SUBTRACT_FROM_TRIGGERING_ROLL),
      hiddenBehavior: 'CLEAR'
    })
  )
}
