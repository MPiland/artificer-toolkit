import {
  isMergedPart,
  type CanvasBlock,
  type CanvasField,
  type CanvasNode
} from './authoringCanvasModel'

/** The section the resolver gives a node map that names none. */
const UNNAMED_SECTION_ID = 'default'

export type CanvasFieldGroup = { id: string; label: string; fields: readonly CanvasField[] }

/** The node map's own section for a field, where it names one. */
function getFieldSection(block: CanvasBlock, field: CanvasField) {
  const path = field.node.path.join('.')
  const section = block.scope.steps
    .flatMap((step) => step.sections)
    .find((candidate) => candidate.nodes.some((node) => node.path.join('.') === path))
  return section?.id === UNNAMED_SECTION_ID ? undefined : section
}

/**
 * A list its box exists to hold, which the node map gives a page of its own in the Advanced form. It
 * sits open on the box, never behind a group or a row of its own.
 */
export const isOwnList = (node: CanvasField['node']) =>
  node.kind === 'GROUP' &&
  node.groupKind === 'ARRAY' &&
  (node.presentation === 'branch' || node.presentation === 'focused')

/** An optional field of a sectioned map has one home: its section's group, or the box itself. */
export function isSectionedOptional(node: CanvasNode, block: CanvasBlock, field: CanvasField) {
  return (
    !node.isDetail &&
    !field.node.required &&
    !field.opensDetail &&
    !isOwnList(field.node) &&
    !isMergedPart(field.node) &&
    getFieldSection(block, field) !== undefined
  )
}

/** A block's collapsible groups. A section with one optional field leaves it on the box. */
export function getFieldGroups(node: CanvasNode, block: CanvasBlock): CanvasFieldGroup[] {
  const groups = new Map<string, { id: string; label: string; fields: CanvasField[] }>()
  for (const field of block.fields) {
    if (!isSectionedOptional(node, block, field)) continue
    const { id, label } = getFieldSection(block, field)!
    const group = groups.get(id) ?? { id, label, fields: [] }
    group.fields.push(field)
    groups.set(id, group)
  }
  return [...groups.values()].filter((group) => group.fields.length > 1)
}

/** Under which key a group is open. */
export function getFieldGroupKey(node: CanvasNode, block: CanvasBlock, groupId: string) {
  return `group:${node.id}:${block.fieldPathPrefix ?? ''}:${groupId}`
}

/** The keys of the groups that hold a field. */
export function getGroupKeysHolding(node: CanvasNode, fieldName: string) {
  return node.blocks.flatMap((block) =>
    getFieldGroups(node, block)
      .filter((group) => group.fields.some((field) => field.fieldName === fieldName))
      .map((group) => getFieldGroupKey(node, block, group.id))
  )
}
