import type { NodeSectionSpec } from '#utils'

/**
 * The named groups of an effect path and its result blocks. A field that names none stays under
 * `details`, which the canvas draws on the box itself. No field is kept anywhere else.
 */
export const EFFECT_FIELD_SECTIONS = {
  details: { id: 'default', label: 'Details', order: 0 },
  amount: { id: 'amount', label: 'Amount changes', order: 1 },
  reach: { id: 'reach', label: 'Range and targets', order: 2 },
  ending: { id: 'ending', label: 'Duration and ending', order: 3 },
  activation: { id: 'activation', label: 'Activation', order: 4 },
  special: { id: 'special', label: 'Special cases', order: 5 }
} satisfies Record<string, NodeSectionSpec>
