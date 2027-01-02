import type { FeatureRollDefinitionAuthored } from '#authored'
import { buildNodeMap, SYSTEM_FIELD_AUTHORING } from '#utils'

const rollDefinition = buildNodeMap<FeatureRollDefinitionAuthored>()

export const FEATURE_ROLL_DEFINITION_NODE_MAP = rollDefinition.define(
  'featureRollDefinition',
  ({ map, nodes, data }) => {
    const { text, number, selectSingle } = nodes
    const { table } = data
    map
      .set('label', text(['label'], 'Label'))
      .set(
        'kind',
        selectSingle(['kind'], 'Kind', {
          kind: 'INLINE_OPTIONS',
          options: [
            { code: 'ATTACK', label: 'Attack' },
            { code: 'DAMAGE', label: 'Damage' },
            { code: 'HEALING', label: 'Healing' },
            { code: 'ABILITY_CHECK', label: 'Ability Check' },
            { code: 'SAVING_THROW', label: 'Saving Throw' }
          ]
        })
      )
      .set(
        'diceConfig',
        text(['diceConfig'], 'Dice', { constraints: { format: 'DICE' }, requiredIf: true })
      )
      .set(
        'rollMode',
        selectSingle(['rollMode'], 'Advantage or Disadvantage', {
          kind: 'DATA',
          relationship: table('roll_modes', { selectColumns: ['id', 'label', 'description'] })
        })
      )
      .set('chargeCost', number(['chargeCost'], 'Charge Cost'))
      .set('order', number(['order'], 'Order', SYSTEM_FIELD_AUTHORING))
  }
)
