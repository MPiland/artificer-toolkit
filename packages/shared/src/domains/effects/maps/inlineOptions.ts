import type { CoreMeta } from '#core'

/** A select source listing fixed options. */
export const inlineOptions = (options: readonly CoreMeta[]) => ({
  kind: 'INLINE_OPTIONS' as const,
  options
})
