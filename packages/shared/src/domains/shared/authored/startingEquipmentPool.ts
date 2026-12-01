import { EQUIPMENT_PROPERTY_CODE } from '#core'

/**
 * Whether a piece of Equipment is in the pool a CHOSEN starting-equipment item offers. A listed
 * item (`equipmentIds`) offers exactly those. A kind pool (a category and/or properties) offers
 * every matching item except magic items, unless the item itself asks for the MAGIC property.
 */
export function isEquipmentInStartingEquipmentPool(
  item: {
    equipmentIds?: readonly string[]
    category?: string
    properties?: readonly string[]
  },
  equipment: {
    id: string
    category?: string
    properties: readonly string[]
  }
): boolean {
  if (item.equipmentIds && !item.equipmentIds.includes(equipment.id)) return false
  if (item.category && equipment.category !== item.category) return false
  if (item.properties?.some((property) => !equipment.properties.includes(property))) return false
  if (item.equipmentIds) return true
  return (
    !equipment.properties.includes(EQUIPMENT_PROPERTY_CODE.MAGIC) ||
    Boolean(item.properties?.includes(EQUIPMENT_PROPERTY_CODE.MAGIC))
  )
}
