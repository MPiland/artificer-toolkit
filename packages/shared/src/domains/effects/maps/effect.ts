import type { EffectAuthored } from '#authored'
import { TRIGGER } from '#core'
import { buildNodeMap } from '#utils'
import { INVOCATION_NODE_MAP } from './invocation.js'
import { PATH_NODE_MAP } from './path.js'
import { SYSTEM_FIELD_AUTHORING } from '../../../utils/authoringSchema.js'

export const effect = buildNodeMap<EffectAuthored>()

export const EFFECT_NODE_MAP = effect.define(
  'effect',
  ({ map, nodes }) => {
    const { text, number, groupObject, groupArray } = nodes
    map
      .set('id', text(['id'], 'ID', SYSTEM_FIELD_AUTHORING))
      .set('order', number(['order'], 'Order', SYSTEM_FIELD_AUTHORING))
      .set(
        'invocation',
        groupObject(['invocation'], 'How It Starts', () => INVOCATION_NODE_MAP, {
          requiredIf: true,
          presentation: 'inline'
        })
      )
      .set(
        'paths',
        groupArray(['paths'], 'Outcome Paths', () => PATH_NODE_MAP, {
          presentation: 'branch',
          requiredIf: true
        })
      )
  },
  {
    collection: {
      rowSummary: 'effect'
    },
    part: {
      display: 'node',
      kindPath: ['invocation', 'triggerCode'],
      showsKind: true,
      usualKinds: {
        spell: [
          TRIGGER.SAVING_THROW,
          TRIGGER.MELEE_SPELL_ATTACK,
          TRIGGER.RANGED_SPELL_ATTACK,
          TRIGGER.ACTIVATED
        ]
      }
    }
  }
)

export { INVOCATION_NODE_MAP } from './invocation.js'
export { MANIFEST_BEHAVIOR_NODE_MAP } from './path.js'
export { MANIFEST_BEHAVIOR_NODE_MAP as MANIFEST_NESTED_EFFECT_NODE_MAP } from './path.js'
