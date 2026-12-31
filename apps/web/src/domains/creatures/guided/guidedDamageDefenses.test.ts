import { describe, expect, it } from 'vitest'
import type { DamageDefenseDto } from '@artificer-toolkit/schema/shared/damageDefense'
import { plainDamageTypeIds, withPlainDamageTypeIds } from './guidedDamageDefenses'

const limited: DamageDefenseDto = {
  kind: 'RESISTANCE',
  damageTypeIds: ['slashing'],
  bypassedBy: ['SILVERED']
}
const defenses: DamageDefenseDto[] = [
  { kind: 'RESISTANCE', damageTypeIds: ['fire'] },
  limited,
  { kind: 'RESISTANCE', damageTypeIds: ['fire', 'cold'], bypassedBy: [] },
  { kind: 'IMMUNITY', damageTypeIds: ['poison'] }
]

describe('the damage defenses Guided asks for', () => {
  it('shows each damage type of a kind once, without the limited defenses', () => {
    expect(plainDamageTypeIds(defenses, 'RESISTANCE')).toEqual(['fire', 'cold'])
    expect(plainDamageTypeIds(defenses, 'VULNERABILITY')).toEqual([])
  })

  it('writes one defense for the answer and keeps limited defenses and other kinds', () => {
    expect(withPlainDamageTypeIds(defenses, 'RESISTANCE', ['acid'])).toEqual([
      limited,
      { kind: 'IMMUNITY', damageTypeIds: ['poison'] },
      { kind: 'RESISTANCE', damageTypeIds: ['acid'] }
    ])
    expect(withPlainDamageTypeIds(defenses, 'IMMUNITY', [])).toEqual(defenses.slice(0, 3))
  })
})
