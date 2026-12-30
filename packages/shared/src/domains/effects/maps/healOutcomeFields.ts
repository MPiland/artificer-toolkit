import { EFFECT_KIND, HEAL_VALUE_OPTIONS } from '#core'
import { buildNodeMap } from '#utils'
import type { HealDamageDealtPayload } from '../authored/heal.js'
import { damageOutcomeSource } from './damageOutcomeSource.js'
import type { OutcomeNodeMapApi } from './path.js'

const healFraction = buildNodeMap<HealDamageDealtPayload['fraction']>()

const HEAL_FRACTION_NODE_MAP = healFraction.define('healFraction', ({ map, nodes }) => {
  const { number } = nodes
  map
    .set(
      'numerator',
      number(['numerator'], 'Numerator', { constraints: { minimum: 1 }, requiredIf: true })
    )
    .set(
      'denominator',
      number(['denominator'], 'Denominator', { constraints: { minimum: 1 }, requiredIf: true })
    )
})

/** The fields only a HEAL outcome has beyond a damage-like amount: what its value is read from (D181). */
export function registerHealOutcomeFields(
  map: OutcomeNodeMapApi['map'],
  nodes: OutcomeNodeMapApi['nodes'],
  cond: OutcomeNodeMapApi['cond'],
  logic: OutcomeNodeMapApi['logic'],
  data: OutcomeNodeMapApi['data']
) {
  const { selectSingle, groupObject } = nodes
  const local = cond.local()
  const isHeal = local.field(['effectKind']).eq(EFFECT_KIND.HEAL)
  const isPool = logic.and([isHeal, local.field(['valueKind']).eq('POOL')])
  const isSplit = logic.and([isPool, local.field(['splitKind']).eq('CASTER_DIVIDES')])
  const isDamageDealt = logic.and([isHeal, local.field(['valueKind']).eq('DAMAGE_DEALT')])
  map
    .set(
      'healValueKind',
      selectSingle(
        ['valueKind'],
        'Amount type',
        { kind: 'INLINE_OPTIONS', options: HEAL_VALUE_OPTIONS },
        {
          requiredIf: true,
          showIf: isHeal,
          description: 'Whether the amount is rolled, a set number or taken from a pool.'
        }
      )
    )
    .set(
      'healDamageOutcomeId',
      selectSingle(['damageOutcomeId'], 'Damage Outcome', damageOutcomeSource(data, 1), {
        requiredIf: true,
        showIf: isDamageDealt
      })
    )
    .set(
      'healFraction',
      groupObject(['fraction'], 'Fraction', () => HEAL_FRACTION_NODE_MAP, {
        presentation: 'inline',
        requiredIf: true,
        showIf: isDamageDealt
      })
    )
    .set(
      'healRecipient',
      selectSingle(
        ['recipient'],
        'Recipient',
        { kind: 'INLINE_OPTIONS', options: [{ code: 'SOURCE', label: 'The Source' }] },
        { requiredIf: true, showIf: isDamageDealt }
      )
    )
    .set(
      'healSplitKind',
      selectSingle(
        ['splitKind'],
        'Who Splits It',
        {
          kind: 'INLINE_OPTIONS',
          options: [{ code: 'CASTER_DIVIDES', label: 'The Caster Divides It Among Targets' }]
        },
        { showIf: isPool }
      )
    )
    .set(
      'healSplitCeiling',
      groupObject(
        ['splitCeiling'],
        'Most Each Target Is Restored To',
        () => HEAL_FRACTION_NODE_MAP,
        {
          presentation: 'inline',
          showIf: isSplit
        }
      )
    )
}
