import type { EffectAuthored, FeatureEffectAuthored } from '#authored'
import { TRIGGER } from '#core'
import { buildNodeMap, SYSTEM_FIELD_AUTHORING } from '#utils'
import { INVOCATION_NODE_MAP } from './invocation.js'
import { PATH_NODE_MAP } from './path.js'

// A Feature effect may also name the action it takes, which decides whether it needs paths.
export const effect = buildNodeMap<
  EffectAuthored & Pick<FeatureEffectAuthored, 'grantedSpellCast' | 'weaponAttack'>
>()

export const EFFECT_NODE_MAP = effect.define(
  'effect',
  ({ map, nodes, cond, logic }) => {
    const { text, number, groupObject, groupArray } = nodes
    const local = cond.local()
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
          // An action that casts a granted spell, or attacks with the wielded weapons, needs none.
          requiredIf: logic.and([
            logic.not(local.holds(['grantedSpellCast'])),
            logic.not(local.holds(['weaponAttack']))
          ])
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
