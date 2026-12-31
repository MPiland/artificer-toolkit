import type { DamageDefenseAuthored } from '#authored'
import {
  DAMAGE_DEFENSE_BYPASS_OPTIONS,
  DAMAGE_DEFENSE_KIND,
  DAMAGE_DEFENSE_KIND_OPTIONS
} from '#core'
import { AUTHORING_ACTION_PRESENTATIONS, buildNodeMap } from '#utils'

const damageDefense = buildNodeMap<DamageDefenseAuthored>()

export const DAMAGE_DEFENSE_NODE_MAP = damageDefense.define(
  'damageDefense',
  ({ map, nodes, cond, data, logic }) => {
    const kind = cond.local().field(['kind'])
    map
      .set(
        'kind',
        nodes.selectSingle(
          ['kind'],
          'Defense',
          { kind: 'INLINE_OPTIONS', options: DAMAGE_DEFENSE_KIND_OPTIONS },
          { order: 1, requiredIf: true }
        )
      )
      .set(
        'damageTypeIds',
        nodes.selectMulti(
          ['damageTypeIds'],
          'Damage Types',
          {
            kind: 'DATA',
            relationship: data.table('damage_types', {
              selectColumns: ['id', 'label', 'description']
            })
          },
          { order: 2, requiredIf: true }
        )
      )
      .set(
        'bypassedBy',
        nodes.selectMulti(
          ['bypassedBy'],
          'Except Attacks That Are',
          { kind: 'INLINE_OPTIONS', options: DAMAGE_DEFENSE_BYPASS_OPTIONS },
          {
            order: 3,
            showIf: logic.or([
              kind.eq(DAMAGE_DEFENSE_KIND.RESISTANCE),
              kind.eq(DAMAGE_DEFENSE_KIND.IMMUNITY)
            ]),
            hiddenBehavior: 'CLEAR'
          }
        )
      )
  },
  { summaryPattern: '{kind} {damageTypeIds}[ except {bypassedBy}]' }
)

/** The one Damage Defenses list. Its rows stay open, so an author reads every defense at once. */
export const DAMAGE_DEFENSES_GROUP = {
  presentation: 'inline',
  authoring: {
    collection: {
      itemLabel: 'Damage Defense',
      nameFrom: 'kind',
      actions: [
        {
          type: 'collection.add',
          label: 'Add Damage Defense',
          presentation: AUTHORING_ACTION_PRESENTATIONS.button
        },
        {
          type: 'collection.remove',
          label: 'Remove Damage Defense',
          presentation: AUTHORING_ACTION_PRESENTATIONS.icon
        }
      ],
      rowLayout: 'card',
      rowExpansion: 'expanded'
    }
  }
} as const
