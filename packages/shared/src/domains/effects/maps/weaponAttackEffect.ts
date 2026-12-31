import { WEAPON_ATTACK_TRIGGER_CODES } from '#core'
import type { ConditionIfExpr } from '#utils'

type Asked<TValue> = { eq(value: TValue): ConditionIfExpr }

/**
 * Whether an effect is an attack made with a weapon: used, and on a weapon-attack trigger. Takes
 * the effect's invocation kind and trigger as its own map reads them.
 */
export function isWeaponAttackEffect(
  invocationKind: Asked<'PASSIVE'>,
  triggerCode: Asked<(typeof WEAPON_ATTACK_TRIGGER_CODES)[number]>
): ConditionIfExpr {
  return {
    kind: 'AND',
    expressions: [
      { kind: 'NOT', expression: invocationKind.eq('PASSIVE') },
      { kind: 'OR', expressions: WEAPON_ATTACK_TRIGGER_CODES.map((code) => triggerCode.eq(code)) }
    ]
  }
}
