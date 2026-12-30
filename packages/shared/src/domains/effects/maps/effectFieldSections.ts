import type { NodeSectionSpec } from '#utils'

/**
 * The named groups of an effect path and its result blocks. A field that names none stays under
 * `details`, which the canvas draws on the box itself.
 */
export const EFFECT_FIELD_SECTIONS = {
  details: { id: 'default', label: 'Details', order: 0 },
  reach: { id: 'reach', label: 'Range and targets', order: 1 },
  ending: { id: 'ending', label: 'Duration and ending', order: 2 },
  special: { id: 'special', label: 'Special cases', order: 3 }
} satisfies Record<string, NodeSectionSpec>
