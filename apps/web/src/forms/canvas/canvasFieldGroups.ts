import {
  isMergedPart,
  type CanvasBlock,
  type CanvasField,
  type CanvasNode
} from './authoringCanvasModel'

/** The section the resolver gives a node map that names none. */
const UNNAMED_SECTION_ID = 'default'

export type CanvasFieldGroup = {
  id: string
  label: string
  description?: string
  members: readonly { block: CanvasBlock; field: CanvasField }[]
}

/** The node map's own section for a field, where it names one. */
function getFieldSection(scope: CanvasBlock['scope'], nodeId: string) {
  // By id: a hidden node of the same map may store to the same path.
  const section = scope.steps
    .flatMap((step) => step.sections)
    .find((candidate) => candidate.nodes.some((node) => node.id === nodeId))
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

/** An optional or bookkeeping field of a sectioned map has one home: its group, or the box. */
function isSectionedOptional(node: CanvasNode, block: CanvasBlock, field: CanvasField) {
  return (
    !node.isDetail &&
    (!field.node.required || (field.isQuiet && field.hasContent)) &&
    !field.opensDetail &&
    !isOwnList(field.node) &&
    !isMergedPart(field.node) &&
    getFieldSection(block.scope, field.node.id) !== undefined
  )
}

/**
 * A node's collapsible groups, each holding its section's fields from every block. A section with one
 * such field leaves it on the box.
 */
export function getFieldGroups(node: CanvasNode): CanvasFieldGroup[] {
  const sections = new Map<
    string,
    { order: number; group: CanvasFieldGroup & { members: CanvasFieldGroup['members'][number][] } }
  >()
  for (const block of node.blocks) {
    // A group kept behind its own row holds all of its fields there.
    if (block.fold) continue
    for (const field of block.fields) {
      if (!isSectionedOptional(node, block, field)) continue
      const { description, id, label, order } = getFieldSection(block.scope, field.node.id)!
      const section = sections.get(id) ?? {
        order,
        group: { id, label, description, members: [] }
      }
      section.group.members.push({ block, field })
      sections.set(id, section)
    }
  }
  return [...sections.values()]
    .sort((left, right) => left.order - right.order)
    .map(({ group }) => group)
    .filter((group) => group.members.length > 1)
}

/** Under which key a group is open. */
export function getFieldGroupKey(node: CanvasNode, groupId: string) {
  return `group:${node.id}:${groupId}`
}

/** Marks a field whose group stands open because the field was just added. */
export const getRevealKey = (fieldName: string) => `reveal:${fieldName}`

/**
 * The keys that open the way to a value on its box: the groups that hold its field, the field's own
 * row, and the row of every group between the field and the value.
 */
export function getKeysOpening(
  node: CanvasNode,
  { fieldName, node: fieldNode }: CanvasField,
  target: string
) {
  const opensItself = fieldNode.kind === 'GROUP' || fieldNode.type === 'RICH_TEXT'
  const inner = target.slice(fieldName.length).split('.').slice(1, -1)
  return [
    ...getFieldGroups(node)
      .filter((group) => group.members.some(({ field }) => field.fieldName === fieldName))
      .map((group) => getFieldGroupKey(node, group.id)),
    ...(opensItself
      ? [
          fieldName,
          ...inner.map((_, index) => [fieldName, ...inner.slice(0, index + 1)].join('.'))
        ]
      : [])
  ]
}
