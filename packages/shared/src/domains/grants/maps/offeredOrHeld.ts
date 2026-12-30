import { type CoreMeta } from '#core'
import { type NodeInlineSource } from '#utils'

/** The publishable options, plus a refused one the record already holds so it still shows. */
export function offeredOrHeld(
  path: ['valueDomainCode'] | ['modifierKind'],
  options: readonly CoreMeta[],
  refused: readonly string[]
): NodeInlineSource {
  return {
    kind: 'INLINE_GROUPS',
    optionGroups: [
      {
        showIf: { kind: 'AND', expressions: [] },
        options: options.filter((option) => !refused.includes(option.code))
      },
      ...options
        .filter((option) => refused.includes(option.code))
        .map((option) => ({
          showIf: {
            kind: 'PREDICATE' as const,
            from: 'LOCAL' as const,
            path,
            op: '=' as const,
            value: option.code
          },
          options: [option]
        }))
    ]
  }
}
