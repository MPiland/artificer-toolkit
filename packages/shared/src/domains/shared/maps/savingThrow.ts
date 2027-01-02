import type { SavingThrowAuthored } from '#authored'
import { SAVING_THROW_DC_METHOD, SAVING_THROW_DC_METHOD_OPTIONS } from '#core'
import { buildNodeMap } from '#utils'
import { OUTCOME_BONUS_NODE_MAPS } from './outcomeBonus.js'

const savingThrow = buildNodeMap<SavingThrowAuthored>()

export const SAVING_THROW_NODE_MAP = savingThrow.define(
  'savingThrow',
  ({ map, cond, nodes, logic, data }) => {
    map.clearWhenHidden(['baseDc', 'bonuses'])
    const { selectSingle, number, groupArray } = nodes
    const { or } = logic
    const local = cond.local()
    const { table } = data

    map
      .set(
        'dcMethod',
        selectSingle(
          ['dcMethod'],
          'Save DC',
          {
            kind: 'INLINE_OPTIONS',
            options: SAVING_THROW_DC_METHOD_OPTIONS
          },
          {
            order: 1,
            description: 'The number the save has to meet or beat.',
            requiredIf: true
          }
        )
      )
      .set(
        'abilityDefinitionId',
        selectSingle(
          ['abilityDefinitionId'],
          'Save Ability',
          {
            kind: 'DATA',
            relationship: table('ability_definitions', {
              selectColumns: ['id', 'label', 'description']
            })
          },
          {
            order: 2,
            description: 'The ability the target rolls to resist.',
            requiredIf: true,
            showIf: or([
              local.field(['dcMethod']).eq(SAVING_THROW_DC_METHOD.FIXED_DC),
              local.field(['dcMethod']).eq(SAVING_THROW_DC_METHOD.SOURCE_SAVE_DC),
              local.field(['dcMethod']).eq(SAVING_THROW_DC_METHOD.DERIVED_DC)
            ])
          }
        )
      )
      .set(
        'baseDc',
        number(['baseDc'], 'Base DC', {
          order: 3,
          requiredIf: true,
          showIf: or([
            local.field(['dcMethod']).eq(SAVING_THROW_DC_METHOD.FIXED_DC),
            local.field(['dcMethod']).eq(SAVING_THROW_DC_METHOD.DERIVED_DC)
          ])
        })
      )
      .set(
        'bonuses',
        groupArray(['bonuses'], 'Save DC Bonuses', () => OUTCOME_BONUS_NODE_MAPS.SAVE_DC, {
          presentation: 'inline',
          order: 4,
          requiredIf: true,
          showIf: local.field(['dcMethod']).eq(SAVING_THROW_DC_METHOD.DERIVED_DC)
        })
      )
  },
  { part: { display: 'merged' } }
)
