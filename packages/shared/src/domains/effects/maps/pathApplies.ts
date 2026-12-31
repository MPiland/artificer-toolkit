import type { Trigger } from '#core'
import type { ConditionIfBuilder, ConditionIfExpr } from '#utils'

type PathAbove = { pathCode: string; selectionKind: string }
type EffectAbove = { invocation: { kind: 'ACTION' | 'PASSIVE'; triggerCode: Trigger } }

/** The fixed path `up` frames above, and the Effect that holds it. */
function fixedPathAbove<TLocal extends object>(
  cond: ConditionIfBuilder<TLocal>,
  up: number,
  pathCode: string
) {
  const path = cond.ancestor<PathAbove>(up)
  return {
    invocation: cond.ancestor<EffectAbove>(up + 1),
    onPath: [path.field(['selectionKind']).eq('FIXED'), path.field(['pathCode']).eq(pathCode)]
  }
}

/**
 * Whether the path `up` frames above rides a weapon hit: a passive Effect's fixed ON_HIT path, the
 * only place with a triggering weapon to take a damage type from (D119; the effect contract's
 * `checkWeaponDamageTypeChoices` refuses it anywhere else).
 */
export function ridesWeaponHit<TLocal extends object>(
  cond: ConditionIfBuilder<TLocal>,
  up: number
): ConditionIfExpr {
  const { invocation, onPath } = fixedPathAbove(cond, up, 'ON_HIT')
  return {
    kind: 'AND',
    expressions: [...onPath, invocation.field(['invocation', 'kind']).eq('PASSIVE')]
  }
}

/**
 * Whether the path `up` frames above is the failed save of a saving-throw action, the only result
 * with a margin of its own for a failure-margin rider to read (the effect contract's
 * `checkResolvedResults` refuses the rider anywhere else).
 */
export function failsOwnSave<TLocal extends object>(
  cond: ConditionIfBuilder<TLocal>,
  up: number
): ConditionIfExpr {
  const { invocation, onPath } = fixedPathAbove(cond, up, 'ON_SAVE_FAIL')
  return {
    kind: 'AND',
    expressions: [
      ...onPath,
      { kind: 'NOT', expression: invocation.field(['invocation', 'kind']).eq('PASSIVE') },
      invocation.field(['invocation', 'triggerCode']).eq('SAVING_THROW')
    ]
  }
}
