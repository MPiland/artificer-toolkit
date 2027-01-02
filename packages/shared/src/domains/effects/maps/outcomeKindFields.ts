import { registerConditionOutcomeFields } from './conditionOutcomeFields.js'
import { registerEndEffectsOutcomeFields } from './endEffectsOutcomeFields.js'
import { registerHealOutcomeFields } from './healOutcomeFields.js'
import { registerImposeRollModeOutcomeFields } from './imposeRollModeOutcomeFields.js'
import { registerRemoveFromPlayOutcomeFields } from './removeFromPlayOutcomeFields.js'
import { registerRestoreResourceOutcomeFields } from './restoreResourceOutcomeFields.js'
import { registerReviveOutcomeFields } from './reviveOutcomeFields.js'
import { registerSpellSlotExchangeOutcomeFields } from './spellSlotExchangeOutcomeFields.js'
import { registerTriggeringRollDieOutcomeFields } from './triggeringRollDieOutcomeFields.js'
import type { OutcomeNodeMapApi } from './path.js'

/** The fields that belong to one outcome effect kind, registered beside the common outcome fields. */
export function registerOutcomeKindFields(
  map: OutcomeNodeMapApi['map'],
  nodes: OutcomeNodeMapApi['nodes'],
  cond: OutcomeNodeMapApi['cond'],
  logic: OutcomeNodeMapApi['logic'],
  data: OutcomeNodeMapApi['data']
) {
  registerConditionOutcomeFields(map, nodes, cond, logic, data)
  registerEndEffectsOutcomeFields(map, nodes, cond, data)
  registerHealOutcomeFields(map, nodes, cond, logic, data)
  registerImposeRollModeOutcomeFields(map, nodes, cond, data)
  registerReviveOutcomeFields(map, nodes, cond, logic)
  registerRemoveFromPlayOutcomeFields(map, nodes, cond)
  registerRestoreResourceOutcomeFields(map, nodes, cond)
  registerSpellSlotExchangeOutcomeFields(map, nodes, cond, logic)
  registerTriggeringRollDieOutcomeFields(map, nodes, cond)
}
