/**
 * Labels for charge-bearing item instances: a label shared by several copies of one equipment gets a
 * `#n` suffix so each copy's charges read apart on the Sheet.
 */
export function labelChargeBearingItems(
  inventory: ReadonlyArray<{ id: string; equipmentId: string; customName?: string | undefined }>,
  equipmentForItem: (
    itemId: string,
    equipmentId: string
  ) => { label: string; charges?: unknown } | undefined
): Map<string, string> {
  const copiesByEquipmentId = new Map<string, typeof inventory>()
  for (const item of inventory) {
    if (!equipmentForItem(item.id, item.equipmentId)?.charges) continue
    copiesByEquipmentId.set(item.equipmentId, [
      ...(copiesByEquipmentId.get(item.equipmentId) ?? []),
      item
    ])
  }
  const labelsByItemId = new Map<string, string>()
  for (const copies of copiesByEquipmentId.values()) {
    const baseLabels = copies.map(
      (item) => item.customName ?? equipmentForItem(item.id, item.equipmentId)?.label ?? 'Item'
    )
    const seenCounts = new Map<string, number>()
    copies.forEach((item, index) => {
      const baseLabel = baseLabels[index]!
      const total = baseLabels.filter((label) => label === baseLabel).length
      const position = (seenCounts.get(baseLabel) ?? 0) + 1
      seenCounts.set(baseLabel, position)
      labelsByItemId.set(item.id, total > 1 ? `${baseLabel} #${position}` : baseLabel)
    })
  }
  return labelsByItemId
}
