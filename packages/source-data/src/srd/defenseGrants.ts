import {
  AUTHORING_SELECTION_KIND,
  GRANT_KIND,
  MODIFIER_KIND,
  MODIFIER_SCOPE_KIND,
  VALUE_DOMAIN_CODE,
  type DamageDefenseBypassCode,
  type DamageDefenseKind
} from '@artificer-toolkit/shared/core'
import type { FeatureAuthored, ModifierGrantAuthored } from '@artificer-toolkit/shared/authored'
import { v5 as uuidv5 } from 'uuid'

import { sourceTraitRestriction } from './classes/mechanics.js'

const DEFENSE_GRANT_NAMESPACE = '5d0c8f0e-6c55-4f5e-9a0e-3f6f2b1f7a41'

const DOMAIN_BY_KIND = {
  VULNERABILITY: VALUE_DOMAIN_CODE.DAMAGE_VULNERABILITY,
  RESISTANCE: VALUE_DOMAIN_CODE.DAMAGE_RESISTANCE,
  IMMUNITY: VALUE_DOMAIN_CODE.DAMAGE_IMMUNITY
} as const

/** One printed damage defense; `bypassedBy` holds what defeats "from nonmagical attacks". */
export type PrintedDamageDefenseRow = {
  kind: DamageDefenseKind
  damageTypeIds: string[]
  bypassedBy?: DamageDefenseBypassCode[]
}

/** What a stat block's defense lines print. */
export type StatBlockDefenseRows = {
  damageDefenses?: readonly PrintedDamageDefenseRow[]
  conditionTypeIds?: readonly string[]
}

/**
 * The modifiers of a stat block's defense lines: one for each printed damage defense, then one for
 * its condition immunities. Their ids derive from `holderId`, so the same lines give the same grants.
 */
export function defenseGrants(
  holderId: string,
  { damageDefenses = [], conditionTypeIds = [] }: StatBlockDefenseRows
): ModifierGrantAuthored[] {
  const grantId = (order: number, part: number) =>
    uuidv5(`${holderId}:${order}:${part}`, DEFENSE_GRANT_NAMESPACE)
  const common = {
    grantKind: GRANT_KIND.MODIFIER_GRANT,
    domain: {},
    modifierKind: MODIFIER_KIND.ADD_OPTION,
    scope: MODIFIER_SCOPE_KIND.GLOBAL,
    selectionKind: AUTHORING_SELECTION_KIND.GRANTED
  } as const
  return [
    ...damageDefenses.map(({ kind, damageTypeIds, bypassedBy }, order) => ({
      ...common,
      id: grantId(order, 0),
      valueDomainCode: DOMAIN_BY_KIND[kind],
      payload: { damageTypeIds },
      ...(bypassedBy?.length && {
        restrictions: sourceTraitRestriction(
          (entry) => grantId(order, entry + 1),
          'EXCLUDE',
          bypassedBy
        )
      }),
      order
    })),
    ...(conditionTypeIds.length > 0
      ? [
          {
            ...common,
            id: grantId(damageDefenses.length, 0),
            valueDomainCode: VALUE_DOMAIN_CODE.CONDITION_IMMUNITY,
            payload: { conditionTypeIds: [...conditionTypeIds] },
            order: damageDefenses.length
          }
        ]
      : [])
  ]
}

/** The feature that holds a Creature's printed defenses. Its name carries no meaning in code. */
export function defensesFeature(
  creatureId: string,
  order: number,
  rows: StatBlockDefenseRows
): FeatureAuthored<'CREATURE'> {
  return {
    id: uuidv5(creatureId, DEFENSE_GRANT_NAMESPACE),
    label: 'Defenses',
    description: '',
    grants: { modifiers: defenseGrants(creatureId, rows) },
    order
  }
}
