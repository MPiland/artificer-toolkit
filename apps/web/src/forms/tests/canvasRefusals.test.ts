import { describe, expect, it } from 'vitest'
import { holdRefusal, placeRefusal } from '../canvas/canvasRefusals'

const refused = { code: 'custom', message: 'No.', path: ['effects', 1, 'damageTypeId'] }
const fire = { id: 'a', damageTypeId: 'FIRE' }
const cold = { id: 'b', damageTypeId: 'COLD' }
const held = holdRefusal(refused, { effects: [fire, cold] })

describe('what publication refused, as the values change under it', () => {
  it('stays where it was told of while nothing changes', () => {
    expect(placeRefusal(held, { effects: [fire, cold] })).toBe('effects[1].damageTypeId')
  })

  it('follows its entry when that is moved', () => {
    expect(placeRefusal(held, { effects: [cold, fire] })).toBe('effects[0].damageTypeId')
  })

  it('follows its entry when one before it is removed, and does not mark the next one', () => {
    const acid = { id: 'c', damageTypeId: 'ACID' }
    const three = holdRefusal(refused, { effects: [fire, cold, acid] })
    expect(placeRefusal(three, { effects: [cold, acid] })).toBe('effects[0].damageTypeId')
  })

  it('goes when its entry is removed', () => {
    expect(placeRefusal(held, { effects: [fire] })).toBeUndefined()
  })

  it('goes when the value it names is changed, as by a step back', () => {
    expect(
      placeRefusal(held, { effects: [fire, { ...cold, damageTypeId: 'ACID' }] })
    ).toBeUndefined()
  })

  it('goes from a whole entry when anything in it is changed', () => {
    const whole = holdRefusal({ ...refused, path: ['effects', 1] }, { effects: [fire, cold] })
    expect(placeRefusal(whole, { effects: [fire, cold] })).toBe('effects[1]')
    expect(placeRefusal(whole, { effects: [fire, { ...cold, dice: '1d6' }] })).toBeUndefined()
  })
})
