import type { DamageDefenseBypassCode, DamageDefenseKind } from '#core'

/**
 * A damage defense a stat block prints. A resistance or immunity with `bypassedBy` applies only to
 * attacks that have none of those traits, as in "bludgeoning, piercing, and slashing from
 * nonmagical attacks that aren't silvered"; without it the defense applies to all such damage.
 */
export interface DamageDefenseAuthored {
  kind: DamageDefenseKind
  damageTypeIds: string[]
  bypassedBy?: DamageDefenseBypassCode[]
}
