import type { PathLifecycleAuthored } from '#authored'
import {
  ACTIVATION_OPTIONS,
  PATH_LIFECYCLE_EXCLUSIVITY_OPTIONS,
  PATH_LIFECYCLE_RECURRING_KIND_OPTIONS,
  PATH_LIFECYCLE_RETURNS_ON_OPTIONS
} from '#core'
import { AUTHORING_ACTION_PRESENTATIONS, buildNodeMap, type NodeMap } from '#utils'
import { inlineOptions } from './inlineOptions.js'
import { PATH_LIFECYCLE_END_TRIGGER_NODE_MAP } from './lifecycleEndTrigger.js'
import { PATH_LIFECYCLE_EFFECT_OFFER_NODE_MAP } from './pathLifecycleEffectOffer.js'
import {
  PATH_LIFECYCLE_ESCAPE_NODE_MAP,
  PATH_LIFECYCLE_ON_END_NODE_MAP,
  PATH_LIFECYCLE_TURN_END_GATE_NODE_MAP
} from './pathLifecycleEnds.js'
import { PATH_LIFECYCLE_TURN_ANCHOR_NODE_MAP } from './pathLifecycleTurnAnchor.js'
import { EFFECT_SELECT_SOURCE } from '../../shared/maps/effectId.js'

const pathLifecycle = buildNodeMap<PathLifecycleAuthored>()
const pathLifecycleHolderEnd = buildNodeMap<NonNullable<PathLifecycleAuthored['holderEnd']>>()
const pathLifecycleGrantedAction =
  buildNodeMap<NonNullable<PathLifecycleAuthored['grantedActions']>[number]>()

const PATH_LIFECYCLE_HOLDER_END_NODE_MAP: NodeMap<NonNullable<PathLifecycleAuthored['holderEnd']>> =
  pathLifecycleHolderEnd.define('pathLifecycleHolderEnd', ({ map, nodes }) => {
    const { selectSingle } = nodes

    map.set(
      'activation',
      selectSingle(['activation'], 'Action Cost', inlineOptions(ACTIVATION_OPTIONS), {
        requiredIf: true
      })
    )
  })

const PATH_LIFECYCLE_GRANTED_ACTION_NODE_MAP: NodeMap<
  NonNullable<PathLifecycleAuthored['grantedActions']>[number]
> = pathLifecycleGrantedAction.define(
  'pathLifecycleGrantedAction',
  ({ map, nodes, data, cond, logic }) => {
    const { selectSingle, selectMulti, number, toggle } = nodes
    const { table } = data
    const isFree = cond.local().field(['activation']).eq('FREE')
    // An offer that includes a weapon attack may name no other action.
    const offersNoWeaponAttack = logic.not(cond.local().field(['weaponAttack']).eq(true))

    map
      .set(
        'activation',
        selectSingle(
          ['activation'],
          'Action Cost',
          {
            kind: 'INLINE_OPTIONS',
            options: ACTIVATION_OPTIONS.filter(({ code }) => code !== 'REACTION')
          },
          { requiredIf: true }
        )
      )
      .set(
        'usesPerTurn',
        number(['usesPerTurn'], 'Uses Per Turn', {
          requiredIf: isFree,
          showIf: isFree,
          constraints: { minimum: 1, maximum: 10 }
        })
      )
      .set(
        'actionDefinitionIds',
        selectMulti(
          ['actionDefinitionIds'],
          'Actions',
          {
            kind: 'DATA',
            relationship: table('basic_actions', { selectColumns: ['id', 'label'] })
          },
          { requiredIf: offersNoWeaponAttack }
        )
      )
      .set('weaponAttack', toggle(['weaponAttack'], 'Includes One Weapon Attack'))
  }
)

/** How a map draws a lifecycle group. "Add Ends early when" does not read, so it says its own. */
export const ENDS_EARLY = {
  presentation: 'inline',
  description: 'What ends this before its duration runs out.',
  authoring: {
    actions: [
      {
        type: 'collection.add',
        label: 'Add early ending',
        presentation: AUTHORING_ACTION_PRESENTATIONS.button
      },
      {
        type: 'collection.remove',
        label: 'Remove early ending',
        presentation: AUTHORING_ACTION_PRESENTATIONS.icon
      }
    ],
    emptyLabel: 'No early ending has been configured yet.'
  }
} as const

export const PATH_LIFECYCLE_NODE_MAP: NodeMap<PathLifecycleAuthored> = pathLifecycle.define(
  'pathLifecycle',
  ({ map, nodes, data: { table } }) => {
    const { selectSingle, selectMulti, groupObject, groupArray, toggle, number } = nodes

    map
      .set(
        'recurringKind',
        selectSingle(
          ['recurringKind'],
          'Recurring',
          inlineOptions(PATH_LIFECYCLE_RECURRING_KIND_OPTIONS)
        )
      )
      .set(
        'turnAnchor',
        groupObject(['turnAnchor'], 'Turn Anchor', () => PATH_LIFECYCLE_TURN_ANCHOR_NODE_MAP, {
          presentation: 'inline'
        })
      )
      .set(
        'endTriggers',
        groupArray(['endTriggers'], 'End On', () => PATH_LIFECYCLE_END_TRIGGER_NODE_MAP, {
          presentation: 'inline'
        })
      )
      .set(
        'endOnConditionIds',
        selectMulti(['endOnConditionIds'], 'End While Holder Has', {
          kind: 'DATA',
          relationship: table('condition_types', {
            selectColumns: ['id', 'label', 'description']
          })
        })
      )
      .set(
        'returnsOn',
        selectSingle(['returnsOn'], 'Returns On', inlineOptions(PATH_LIFECYCLE_RETURNS_ON_OPTIONS))
      )
      .set(
        'holderEnd',
        groupObject(['holderEnd'], 'Holder Can End', () => PATH_LIFECYCLE_HOLDER_END_NODE_MAP, {
          presentation: 'inline'
        })
      )
      .set(
        'endsWithHeldEffectId',
        selectSingle(['endsWithHeldEffectId'], 'Ends With Held Effect', EFFECT_SELECT_SOURCE)
      )
      .set('fromSourceOnly', toggle(['fromSourceOnly'], 'From Source Only'))
      .set(
        'exclusivity',
        selectSingle(
          ['exclusivity'],
          'Exclusivity',
          inlineOptions(PATH_LIFECYCLE_EXCLUSIVITY_OPTIONS)
        )
      )
      .set(
        'uses',
        number(['uses'], 'Uses before it ends', { constraints: { minimum: 1, maximum: 255 } })
      )
      .set(
        'activeOnlyOnFinalAnchorTurn',
        toggle(['activeOnlyOnFinalAnchorTurn'], 'Active Only On Final Anchor Turn')
      )
      .set('heldBySource', toggle(['heldBySource'], 'Held By Zone'))
      .set(
        'escape',
        groupObject(['escape'], 'Escape', () => PATH_LIFECYCLE_ESCAPE_NODE_MAP, {
          presentation: 'inline'
        })
      )
      .set(
        'onEnd',
        groupObject(['onEnd'], 'When It Ends', () => PATH_LIFECYCLE_ON_END_NODE_MAP, {
          presentation: 'inline'
        })
      )
      .set(
        'turnEndGate',
        groupObject(['turnEndGate'], 'Turn-End Roll', () => PATH_LIFECYCLE_TURN_END_GATE_NODE_MAP, {
          presentation: 'inline'
        })
      )
      .set(
        'grantedActions',
        groupArray(
          ['grantedActions'],
          'Actions Granted While Held',
          () => PATH_LIFECYCLE_GRANTED_ACTION_NODE_MAP,
          { presentation: 'inline' }
        )
      )
      .set(
        'effectOffers',
        groupArray(
          ['effectOffers'],
          'Offers Beside The Holder',
          () => PATH_LIFECYCLE_EFFECT_OFFER_NODE_MAP,
          { presentation: 'inline' }
        )
      )
  }
)
