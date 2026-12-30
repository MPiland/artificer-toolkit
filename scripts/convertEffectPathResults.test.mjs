import { describe, expect, it } from 'vitest'
import { convertEffectPathSource } from './convertEffectPathResults.mjs'

const convert = (source) => convertEffectPathSource(source, 'probe.ts')

const OLD = `export const effect = {
  paths: [
    {
      id: 'a',
      order: 1,
      pathCode: 'ON_HIT',
      groupType: 'SINGLE',
      selectionKind: 'FIXED',
      resultBlock: {
        id: block(1),
        resultKind: 'SINGLE',
        outcomes: [{ id: 'é', effectKind: 'DAMAGE' }]
      }
    },
    {
      id: 'b',
      order: 2,
      pathCode: 'ON_USE',
      groupType: 'CHOICE',
      selectionKind: 'CHOICE' as const,
      options: [
        { id: 'o', order: 1, label: 'One', resultBlock: { resultKind: 'SINGLE', outcomes: [] } }
      ]
    },
    {
      id: 'c',
      order: 3,
      pathCode: 'ON_USE',
      groupType: 'SINGLE',
      selectionKind: 'ROLL_TABLE',
      rollTableKind: 'EXACT',
      dieConfig: '1d2',
      rows: [
        { id: 'r', order: 1, rollValue: 1, resolutionKind: 'RESULT', resultBlock: { id: 'x', order: 4, resultKind: 'SINGLE', outcomes: [] } },
        { id: 's', order: 2, rollValue: 2, resolutionKind: 'REPEAT_TABLE', repeat: { count: 2, rerollValues: [] } }
      ]
    },
    { id: 'd', order: 4, pathCode: 'ON_USE', groupType: 'SINGLE', selectionKind: 'HIT_POINT_TIERS', rows: [] }
  ]
}
`

describe('convertEffectPathSource', () => {
  it('moves every result of a path into results and gives each block an order', () => {
    const { source, unresolved } = convert(OLD)

    expect(unresolved).toEqual([])
    expect(source).toContain(`selectionKind: 'FIXED',
      results: [{
        id: block(1), order: 1,
        resultKind: 'SINGLE',
        outcomes: [{ id: 'é', effectKind: 'DAMAGE' }]
      }]`)
    expect(source).toContain(
      "label: 'One', resultBlocks: [{ order: 1, resultKind: 'SINGLE', outcomes: [] }] }"
    )
    expect(source).toContain("selectionKind: 'CHOICE' as const,\n      results: [")
    expect(source).toContain(
      "resultBlocks: [{ id: 'x', order: 4, resultKind: 'SINGLE', outcomes: [] }] }"
    )
    expect(source).toContain("dieConfig: '1d2',\n      results: [")
    expect(source).toContain("selectionKind: 'HIT_POINT_TIERS', results: [] }")
    expect(source).not.toMatch(/resultBlock\b|options|rows/)
  })

  it('changes nothing in a file it has already converted', () => {
    const once = convert(OLD).source

    expect(convert(once)).toEqual({ source: once, unresolved: [] })
  })

  it('leaves lists that only share a name with a path list', () => {
    const source = "const select = { selectionKind: 'CHOSEN', options: [1], rows: [2] }\n"

    expect(convert(source)).toEqual({ source, unresolved: [] })
  })

  it('reports what it cannot read in full and leaves it as written', () => {
    const source = `const block = path.resultBlock
const a = { ...path, resultBlock: { ...block, outcomes: [] } }
const b = { pathCode: 'ON_HIT', selectionKind: 'FIXED', resultBlock: block }
const c = { pathCode: 'ON_HIT', selectionKind: kind, options: [] }
type D = Extract<Path, { resultBlock: unknown }>
const e = 'resultBlock' in path
expect(parsed).toMatchObject({ resultBlock: { resultKind: 'SINGLE' } })
`
    const result = convert(source)

    expect(result.source).toBe(source)
    expect(result.unresolved.map(({ line }) => line)).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('keeps the variable a shorthand list names', () => {
    const source = "const path = { pathCode: 'ON_USE', selectionKind: 'CHOICE', options }\n"

    expect(convert(source)).toEqual({
      source: "const path = { pathCode: 'ON_USE', selectionKind: 'CHOICE', results: options }\n",
      unresolved: []
    })
  })
})
