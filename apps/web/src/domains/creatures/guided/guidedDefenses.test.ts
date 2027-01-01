import { featureDtoSchema, type FeatureDto } from '@artificer-toolkit/schema/features/feature'
import { printedDefenses } from '@artificer-toolkit/shared/core'
import {
  defensesFeature,
  type StatBlockDefenseRows
} from '@artificer-toolkit/source-data/srd/defenseGrants.js'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { describe, expect, it } from 'vitest'

import { guidedDefenseIds, splitGuidedDefenses, withGuidedDefense } from './guidedDefenses'

const damageTypeId = (code: string) =>
  srdSystemRecord.damageTypes.find((type) => type.code === code)!.id
const charmed = srdSystemRecord.conditionTypes.find((type) => type.code === 'CHARMED')!.id
const [fire, cold, slashing] = ['FIRE', 'COLD', 'SLASHING'].map(damageTypeId) as [
  string,
  string,
  string
]
const bite: FeatureDto = { id: 'bite', label: 'Bite', description: 'A bite.', order: 1 }
const defenses = (damageDefenses: StatBlockDefenseRows['damageDefenses']) =>
  featureDtoSchema.parse(defensesFeature('creature', 2, { damageDefenses }))

describe('the defenses Guided asks for', () => {
  it('go in one feature the first answer adds and the last empty answer removes', () => {
    const resistant = withGuidedDefense([bite], 'DAMAGE_RESISTANCE', [fire])
    const both = withGuidedDefense(resistant, 'CONDITION_IMMUNITY', [charmed])

    expect(both).toHaveLength(2)
    expect(splitGuidedDefenses(both).others).toEqual([bite])
    expect(printedDefenses(both)).toEqual({
      damageDefenses: [{ kind: 'RESISTANCE', damageTypeIds: [fire] }],
      conditionImmunities: [charmed]
    })
    expect(guidedDefenseIds(both, 'DAMAGE_RESISTANCE')).toEqual([fire])
    expect(guidedDefenseIds(both, 'CONDITION_IMMUNITY')).toEqual([charmed])
    expect(guidedDefenseIds(both, 'DAMAGE_IMMUNITY')).toEqual([])

    const withoutResistance = withGuidedDefense(both, 'DAMAGE_RESISTANCE', [])
    expect(withGuidedDefense(withoutResistance, 'CONDITION_IMMUNITY', [])).toEqual([bite])
  })

  it('keep a defense Advanced limited to some attacks', () => {
    const limited = defenses([
      { kind: 'RESISTANCE', damageTypeIds: [slashing], bypassedBy: ['MAGICAL'] },
      { kind: 'RESISTANCE', damageTypeIds: [fire] }
    ])
    expect(guidedDefenseIds([limited], 'DAMAGE_RESISTANCE')).toEqual([fire])

    const changed = withGuidedDefense([limited], 'DAMAGE_RESISTANCE', [cold])
    expect(printedDefenses(changed).damageDefenses).toEqual([
      {
        kind: 'RESISTANCE',
        damageTypeIds: [slashing],
        restriction: { constraint: 'EXCLUDE', traits: ['MAGICAL'] }
      },
      { kind: 'RESISTANCE', damageTypeIds: [cold] }
    ])
    expect(withGuidedDefense(changed, 'DAMAGE_RESISTANCE', [])).toHaveLength(1)
  })

  it('leave a described feature that grants a defense to its author', () => {
    const hide = {
      ...defenses([{ kind: 'IMMUNITY', damageTypeIds: [fire] }]),
      description: 'Its hide is cinder.'
    }
    expect(guidedDefenseIds([hide], 'DAMAGE_IMMUNITY')).toEqual([])
    const added = withGuidedDefense([hide], 'DAMAGE_IMMUNITY', [cold])
    expect(added[0]).toEqual(hide)
    expect(added).toHaveLength(2)
  })
})
