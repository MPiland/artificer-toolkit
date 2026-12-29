import { EQUIPMENT_CATEGORY_CODE, EQUIPMENT_PROPERTY_CODE } from '@artificer-toolkit/shared/core'
import {
  compileModifierGrant,
  type CompiledEffectGroup,
  type CompiledModifierGrant
} from '@artificer-toolkit/shared/compilers'
import {
  weaponAbilityModifiers,
  withOffHandDamage,
  type EquipmentChildId
} from '@artificer-toolkit/shared/subjects/authored'
import { v5 as uuidv5 } from 'uuid'

import type { EquipmentModifierCapabilityAdapter } from '../../equipmentModifierCapability.js'
import { ABILITY_MODIFIER_KINDS, dnd5eAttackKind } from './attackKind.js'
import { DND5E_SYSTEM_ID } from './identity.js'

const WEAPON_ABILITY_GRANT_NAMESPACE = '0128d25a-3494-4f1b-b1d0-497853bca450'

/** What an item or one of its Features contributes: its actions and its own modifiers. */
type ItemSource = {
  readonly id: string
  readonly effects?: readonly CompiledEffectGroup[]
  readonly modifiers?: readonly CompiledModifierGrant[]
}

/** The roll an ability modifier grant is for; null for any other grant. */
function abilityModifierRoll(modifier: CompiledModifierGrant): string | null {
  return ABILITY_MODIFIER_KINDS.includes(modifier.modifierKind) && 'attackDomain' in modifier.domain
    ? `${modifier.domain.attackDomain}:${modifier.valueDomainCode}`
    : null
}

function weaponAttackDomains({ effects = [] }: ItemSource) {
  const kinds = effects.map(({ invocation }) =>
    invocation.kind === 'ACTION' ? dnd5eAttackKind(invocation.triggerCode) : null
  )
  return (['MELEE', 'RANGED'] as const).filter((domain) => kinds.includes(domain))
}

/**
 * A weapon attack uses its weapon's default ability unless the item authors one for that attack and
 * roll. The attack's own trigger decides melee or ranged, so a weapon with neither property still
 * attacks. The grants belong to whichever source makes the attack, since they are SOURCE-scoped.
 */
export const dnd5eEquipmentModifierCapabilityAdapter: EquipmentModifierCapabilityAdapter = {
  gameSystemId: DND5E_SYSTEM_ID,
  withDefaultModifiers(item) {
    if (item.category !== EQUIPMENT_CATEGORY_CODE.WEAPON) return item
    const authored = new Set(
      [item, ...(item.features ?? [])]
        .flatMap(({ modifiers = [] }) => modifiers)
        .map(abilityModifierRoll)
    )
    const withDefaults = <TSource extends ItemSource>(source: TSource): TSource => {
      const childId: EquipmentChildId = (bucket, index, suffix = '') =>
        uuidv5(`${source.id}:${bucket}:${index}:${suffix}`, WEAPON_ABILITY_GRANT_NAMESPACE)
      const grants = weaponAbilityModifiers(childId, weaponAttackDomains(source), item.properties)
      const missing = (
        item.properties.includes(EQUIPMENT_PROPERTY_CODE.LIGHT)
          ? withOffHandDamage(childId, grants)
          : grants
      )
        .map(compileModifierGrant)
        .filter((grant) => !authored.has(abilityModifierRoll(grant)))
      return missing.length === 0
        ? source
        : { ...source, modifiers: [...(source.modifiers ?? []), ...missing] }
    }
    return withDefaults({
      ...item,
      ...(item.features && { features: item.features.map(withDefaults) })
    })
  }
}
