import type { DamageDefenseDto } from '@artificer-toolkit/schema/shared/damageDefense'

type Kind = DamageDefenseDto['kind']

/** Guided asks only for defenses against all damage of a type; a limited one is Advanced-only. */
const isPlain = (defense: DamageDefenseDto, kind: Kind) =>
  defense.kind === kind && !defense.bypassedBy?.length

export function plainDamageTypeIds(defenses: readonly DamageDefenseDto[], kind: Kind): string[] {
  return [
    ...new Set(defenses.flatMap((defense) => (isPlain(defense, kind) ? defense.damageTypeIds : [])))
  ]
}

/** `defenses` with one plain defense of `kind` for `damageTypeIds`, or none; the rest is kept. */
export function withPlainDamageTypeIds(
  defenses: readonly DamageDefenseDto[],
  kind: Kind,
  damageTypeIds: string[]
): DamageDefenseDto[] {
  const others = defenses.filter((defense) => !isPlain(defense, kind))
  return damageTypeIds.length ? [...others, { kind, damageTypeIds }] : others
}
