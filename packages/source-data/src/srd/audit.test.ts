import { describe, expect, it } from 'vitest'
import { auditCreatureLimitedUses, auditSrdSourceSemantics } from './audit.js'
import { srdBaselineContent } from './index.js'

describe('SRD source semantics', () => {
  it('has no canonical source audit issues', () => {
    expect(auditSrdSourceSemantics()).toEqual([])
  })
})

describe('SRD Creature limited-use audit (D244)', () => {
  const hellHound = srdBaselineContent.subjects.creatures.find(
    (creature) => creature.label === 'Hell Hound'
  )
  if (!hellHound) throw new Error('The SRD Hell Hound is missing.')
  const fireBreath = hellHound.features.find((feature) => feature.label.startsWith('Fire Breath'))
  const breath = fireBreath?.effects?.[0]
  if (!fireBreath?.charges || breath?.invocation.kind !== 'ACTION')
    throw new Error('The SRD Fire Breath action is missing.')
  const { charges } = fireBreath
  const { resourceUse, ...unspentInvocation } = breath.invocation

  const auditFireBreath = (edited: (typeof hellHound.features)[number]) =>
    auditCreatureLimitedUses([
      {
        ...hellHound,
        features: hellHound.features.map((feature) =>
          feature.id === fireBreath.id ? edited : feature
        )
      }
    ])
  const failing = [
    {
      domain: 'creatures',
      id: hellHound.id,
      label: 'Hell Hound',
      issue:
        'limited-use Feature "Fire Breath (Recharge 5-6)" has an action that does not spend its charge',
      paths: [breath.id]
    }
  ]

  it('passes the SRD Hell Hound, whose Fire Breath spends its own charge', () => {
    expect(resourceUse).toEqual({ chargeId: charges.id, cost: 1 })
    expect(auditCreatureLimitedUses([hellHound])).toEqual([])
  })

  it('fails a limited-use action that spends nothing', () => {
    expect(
      auditFireBreath({ ...fireBreath, effects: [{ ...breath, invocation: unspentInvocation }] })
    ).toEqual(failing)
  })

  it('fails a limited-use action that spends another charge than its Feature’s', () => {
    expect(
      auditFireBreath({
        ...fireBreath,
        charges: { ...charges, id: '00000000-0000-4000-8000-0000000d7101' }
      })
    ).toEqual(failing)
  })
  it('fails a limited-use Feature’s option that spends none of its charge (RULES-7)', () => {
    const vampire = srdBaselineContent.subjects.creatures.find(
      (creature) => creature.label === 'Vampire'
    )
    const legendary = vampire?.features.find((feature) => feature.section === 'LEGENDARY_ACTION')
    const move = legendary?.options?.find((option) => option.label === 'Move')
    if (!vampire || !legendary || !move) throw new Error('The SRD Vampire’s Move is missing.')
    const withMove = (edited: typeof move) =>
      auditCreatureLimitedUses([
        {
          ...vampire,
          features: vampire.features.map((feature) =>
            feature.id === legendary.id
              ? {
                  ...legendary,
                  options: legendary.options?.map((option) =>
                    option.id === move.id ? edited : option
                  )
                }
              : feature
          )
        }
      ])
    expect(withMove(move)).toEqual([])
    expect(withMove({ ...move, effects: [] })).toEqual([
      {
        domain: 'creatures',
        id: vampire.id,
        label: 'Vampire',
        issue:
          'limited-use Feature "Legendary Actions" has an option that spends none of its charge',
        paths: [move.id]
      }
    ])
  })
})
