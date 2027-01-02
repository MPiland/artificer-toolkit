import type { SAVING_THROW_DC_METHOD } from '#core'
import type { OutcomeBonusAuthored } from './outcomeBonus.js'

export type SavingThrowAuthored =
  | {
      id: string
      abilityDefinitionId: string
      dcMethod: typeof SAVING_THROW_DC_METHOD.SOURCE_SAVE_DC
    }
  | {
      id: string
      abilityDefinitionId: string
      dcMethod: typeof SAVING_THROW_DC_METHOD.FIXED_DC
      baseDc: number
    }
  | {
      id: string
      abilityDefinitionId: string
      dcMethod: typeof SAVING_THROW_DC_METHOD.DERIVED_DC
      baseDc: number
      bonuses: OutcomeBonusAuthored<'SAVE_DC'>[]
    }
