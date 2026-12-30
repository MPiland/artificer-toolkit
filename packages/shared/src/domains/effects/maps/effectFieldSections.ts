import type { NodeSectionSpec, NodeStepSpec } from '#utils'

/** The one page an effect editor's groups share, as headings under each other. */
const step: NodeStepSpec = { id: 'default', label: 'Details', order: 10 }

/**
 * The named groups of an effect's invocation, paths and result blocks. A field that names none stays
 * under `details`, as does a required field and one that decides which others show.
 */
export const EFFECT_FIELD_SECTIONS = {
  details: { id: 'default', label: 'Details', order: 0, step },
  amount: { id: 'amount', label: 'Amount changes', order: 1, step },
  reach: { id: 'reach', label: 'Range and targets', order: 2, step },
  ending: { id: 'ending', label: 'Duration and ending', order: 3, step },
  special: { id: 'special', label: 'Special cases', order: 4, step },
  limits: { id: 'limits', label: 'Limits and requirements', order: 4, step }
} satisfies Record<string, NodeSectionSpec>
