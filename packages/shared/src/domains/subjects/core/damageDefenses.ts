import type { DamageDefenseAuthored } from '#authored'
import type { DamageDefenseKind } from './creature.js'

function formatAndList(values: readonly string[]): string {
  if (values.length <= 2) return values.join(' and ')
  return `${values.slice(0, -1).join(', ')}, and ${values.at(-1)}`
}

/**
 * A stat block's defenses of one kind: the damage types it always applies to, and each defense
 * limited to some attacks as it is printed ("Bludgeoning, piercing, and slashing from nonmagical
 * attacks that aren't silvered"). A damage type with no label is left out.
 */
export function printedDamageDefenses(
  defenses: readonly DamageDefenseAuthored[],
  kind: DamageDefenseKind,
  damageTypeLabel: (damageTypeId: string) => string | undefined
): { damageTypes: string[]; limited: string[] } {
  const printed: { damageTypes: string[]; limited: string[] } = { damageTypes: [], limited: [] }
  for (const defense of defenses) {
    if (defense.kind !== kind) continue
    const labels = defense.damageTypeIds.flatMap((id) => damageTypeLabel(id) ?? [])
    const bypassedBy = defense.bypassedBy ?? []
    if (labels.length === 0) continue
    if (bypassedBy.length === 0) {
      printed.damageTypes.push(...labels)
      continue
    }
    const materials = bypassedBy.flatMap((bypass) =>
      bypass === 'SILVERED' ? ['silvered'] : bypass === 'ADAMANTINE' ? ['adamantine'] : []
    )
    const text = `${formatAndList(labels.map((label) => label.toLowerCase()))} from ${bypassedBy.includes('MAGICAL') ? 'nonmagical ' : ''}attacks${
      materials.length > 0 ? ` that aren't ${materials.join(' or ')}` : ''
    }`
    printed.limited.push(text.charAt(0).toUpperCase() + text.slice(1))
  }
  return printed
}

/** The stat block line of one kind of defense: plain types first, then each limited defense. */
export function printDamageDefenses(...args: Parameters<typeof printedDamageDefenses>): string {
  const { damageTypes, limited } = printedDamageDefenses(...args)
  return [damageTypes.join(', '), ...limited].filter(Boolean).join('; ')
}
