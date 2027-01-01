import { RULE_VALUE_KIND, type PureRuleOperationContract } from '@artificer-toolkit/shared/rules'
import { sameResultTier, saveFailureMargin, selectResultTier } from '../../resultTiers.js'
import {
  DND5E_NESTED_SAVE_GATE_OPERATION_KEY,
  DND5E_NESTED_SAVE_ROW_OPERATION_KEY,
  DND5E_ROLL_TABLE_ROW_GATE_OPERATION_KEY,
  isDnd5eTestOutcomeRule,
  isSpecializedPath,
  NESTED_SAVE_GATE_CLOSED_PATH
} from './effectActionContracts.js'
import { DND5E_GATE_INPUT_KINDS, gatesAdmit } from './effectActionGates.js'

/**
 * One Failed By row of a nested save: hands its outcomes the save's result path when the failure
 * picks this row of all the save's rows, and a path no authored outcome satisfies otherwise (a made
 * save picks none).
 */
export const dnd5eNestedSaveRowOperation: PureRuleOperationContract = {
  key: DND5E_NESTED_SAVE_ROW_OPERATION_KEY,
  contractVersion: 1,
  executionKind: 'PURE',
  inputs: {
    resultPath: RULE_VALUE_KIND.TEXT,
    total: RULE_VALUE_KIND.NUMBER,
    dc: RULE_VALUE_KIND.NUMBER,
    outcomeRule: RULE_VALUE_KIND.TEXT,
    failedBy: RULE_VALUE_KIND.NUMBER,
    failedByTiers: RULE_VALUE_KIND.TEXT
  },
  outputs: { authorized: RULE_VALUE_KIND.BOOLEAN, resultPath: RULE_VALUE_KIND.TEXT },
  execute(inputs) {
    const { resultPath, total, dc, outcomeRule, failedBy, failedByTiers } = inputs
    if (
      typeof resultPath !== 'string' ||
      !isSpecializedPath(resultPath) ||
      typeof total !== 'number' ||
      typeof dc !== 'number' ||
      typeof failedBy !== 'number' ||
      typeof failedByTiers !== 'string' ||
      !isDnd5eTestOutcomeRule(outcomeRule)
    )
      throw new Error('D&D nested save row requires a settled save and its rows.')
    const selected = selectResultTier(
      { failedByTiers: failedByTiers.split(',').map(Number) },
      {
        saveFailedBy: saveFailureMargin({ dc, total, automatic: outcomeRule === 'SAVE_AUTO_FAIL' })
      }
    )
    const authorized =
      resultPath === 'ON_SAVE_FAIL' && sameResultTier(selected, { failedByTier: { failedBy } })
    return { authorized, resultPath: authorized ? resultPath : NESTED_SAVE_GATE_CLOSED_PATH }
  }
}

/**
 * A nested save band's gate: hands its outcomes the save's result path while every gate kind admits
 * the target, and a path no authored outcome satisfies otherwise. The gate of a Failed By row that
 * was not picked stays closed.
 */
export const dnd5eNestedSaveGateOperation: PureRuleOperationContract = {
  key: DND5E_NESTED_SAVE_GATE_OPERATION_KEY,
  contractVersion: 2,
  executionKind: 'PURE',
  inputs: { resultPath: RULE_VALUE_KIND.TEXT, ...DND5E_GATE_INPUT_KINDS },
  outputs: { authorized: RULE_VALUE_KIND.BOOLEAN, resultPath: RULE_VALUE_KIND.TEXT },
  execute(inputs) {
    const { resultPath } = inputs
    const open = resultPath !== NESTED_SAVE_GATE_CLOSED_PATH
    const admitted = gatesAdmit(inputs)
    if (
      typeof resultPath !== 'string' ||
      (open && !isSpecializedPath(resultPath)) ||
      admitted === null
    )
      throw new Error('D&D nested save gate requires a result path and the gate inputs.')
    return {
      authorized: open && admitted,
      resultPath: admitted ? resultPath : NESTED_SAVE_GATE_CLOSED_PATH
    }
  }
}

/**
 * A roll-table row's gate: hands its outcomes the result path when the table die rolled within the
 * row's faces, and a path no authored outcome satisfies otherwise.
 */
export const dnd5eRollTableRowGateOperation: PureRuleOperationContract = {
  key: DND5E_ROLL_TABLE_ROW_GATE_OPERATION_KEY,
  contractVersion: 1,
  executionKind: 'PURE',
  inputs: {
    roll: RULE_VALUE_KIND.NUMBER,
    rowMin: RULE_VALUE_KIND.NUMBER,
    rowMax: RULE_VALUE_KIND.NUMBER,
    resultPath: RULE_VALUE_KIND.TEXT
  },
  outputs: { authorized: RULE_VALUE_KIND.BOOLEAN, resultPath: RULE_VALUE_KIND.TEXT },
  execute(inputs) {
    const { roll, rowMin, rowMax, resultPath } = inputs
    if (
      typeof roll !== 'number' ||
      typeof rowMin !== 'number' ||
      typeof rowMax !== 'number' ||
      ![roll, rowMin, rowMax].every(Number.isSafeInteger) ||
      rowMin > rowMax ||
      typeof resultPath !== 'string' ||
      !isSpecializedPath(resultPath)
    )
      throw new Error('D&D roll table row gate requires a rolled face, its row and a result path.')
    const authorized = roll >= rowMin && roll <= rowMax
    return { authorized, resultPath: authorized ? resultPath : NESTED_SAVE_GATE_CLOSED_PATH }
  }
}
