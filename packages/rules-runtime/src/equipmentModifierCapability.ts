import type { CharacterBuildSnapshot } from '@artificer-toolkit/shared/core'

type CompiledItem = CharacterBuildSnapshot['equipmentItems'][number]['compiledItem']

/**
 * The modifiers a System's rules give an item a Character carries when the item authors none of its
 * own, such as the ability a weapon attacks with. They join the item's authored modifiers before the
 * grant fold, so every reader sees ordinary contributions of that item.
 */
export interface EquipmentModifierCapabilityAdapter {
  readonly gameSystemId: string
  withDefaultModifiers(item: CompiledItem): CompiledItem
}
