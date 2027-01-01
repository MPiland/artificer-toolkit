import { describe, expect, it } from 'vitest'
import { clearUntouchedBlanks } from '../canvas/untouchedBlanks'

const blank = (value: unknown) => JSON.stringify(value)

describe('the blanks written to show an empty setting', () => {
  it('takes away a blank left as it was written', () => {
    const values = { label: 'Fireball', range: { kind: null } }
    expect(clearUntouchedBlanks(values, new Map([['range', blank({ kind: null })]]))).toEqual({
      values: { label: 'Fireball' },
      cleared: ['range']
    })
  })

  it('keeps a setting the author wrote in', () => {
    const values = { range: { kind: 'SELF' } }
    expect(clearUntouchedBlanks(values, new Map([['range', blank({ kind: null })]]))).toEqual({
      values,
      cleared: []
    })
  })

  it('takes away a setting opened inside another, and then the outer one it left empty', () => {
    const values = { targeting: { mode: null, area: { shape: null } } }
    // Opened outer first, as an author does.
    const blanks = new Map([
      ['targeting', blank({ mode: null })],
      ['targeting.area', blank({ shape: null })]
    ])
    const { values: kept, cleared } = clearUntouchedBlanks(values, blanks)
    expect(JSON.parse(JSON.stringify(kept))).toEqual({})
    expect(cleared).toEqual(['targeting.area', 'targeting'])
  })

  it('keeps an outer setting written in, and still takes away the blank inside it', () => {
    const values = { targeting: { mode: 'AREA', area: { shape: null } } }
    const blanks = new Map([
      ['targeting', blank({ mode: null })],
      ['targeting.area', blank({ shape: null })]
    ])
    const { values: kept, cleared } = clearUntouchedBlanks(values, blanks)
    expect(JSON.parse(JSON.stringify(kept))).toEqual({ targeting: { mode: 'AREA' } })
    expect(cleared).toEqual(['targeting.area'])
  })

  it('keeps to one setting and what was opened inside it', () => {
    const values = { range: { kind: null }, duration: { unit: null } }
    const blanks = new Map([
      ['range', blank({ kind: null })],
      ['duration', blank({ unit: null })]
    ])
    expect(clearUntouchedBlanks(values, blanks, 'range').cleared).toEqual(['range'])
  })
})
