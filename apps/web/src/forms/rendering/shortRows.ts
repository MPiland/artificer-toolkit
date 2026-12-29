import { createContext } from 'react'
import type {
  NodeRuntimeInputNodeDto,
  NodeRuntimeNodeDto,
  NodeRuntimeResolveResponseDto
} from '@artificer-toolkit/schema/api/nodeRuntime'
import { getResolvedAuthoringScope } from '../authoring-schema/resolvedAuthoringScope'
import { toAuthoringFieldName } from '../utils/pathUtils'

/**
 * Set by a surface that draws a repeated group of short items as a table: one header, then one line
 * of inputs for each row. It names the System the column layout is resolved against.
 */
export const ShortRows = createContext<{ systemId: string } | undefined>(undefined)

export type ShortRowColumn = {
  node: NodeRuntimeInputNodeDto
  path: NodeRuntimeInputNodeDto['path']
}

/** The most values that still fit on one line. */
const MAX_COLUMNS = 4
const LINE_INPUT_TYPES: ReadonlySet<NodeRuntimeInputNodeDto['type']> = new Set([
  'TEXT',
  'NUMBER',
  'TOGGLE',
  'SELECT_SINGLE',
  'SELECT_NUMBER'
])

export const listNodes = (model: NodeRuntimeResolveResponseDto): NodeRuntimeNodeDto[] =>
  model.steps.flatMap((step) => step.sections.flatMap((section) => section.nodes))

/**
 * The columns of an item that is only a few single values, counting those of an object drawn inline.
 * Nothing when the item holds anything larger, which keeps its own layout.
 */
export function shortRowColumns(item: NodeRuntimeResolveResponseDto): ShortRowColumn[] | undefined {
  const columns: ShortRowColumn[] = []
  const add = (nodes: NodeRuntimeNodeDto[], parentPath: NodeRuntimeInputNodeDto['path']): boolean =>
    nodes
      .filter((node) => node.visible && node.authoring?.exposure !== 'system')
      .every((node) => {
        const path = [...parentPath, ...node.path]
        if (node.kind === 'INPUT') {
          columns.push({ node, path })
          return LINE_INPUT_TYPES.has(node.type)
        }
        if (node.groupKind !== 'OBJECT' || node.presentation !== 'inline') return false
        const held = getResolvedAuthoringScope(
          item,
          node.childMapId,
          toAuthoringFieldName(undefined, path)
        )
        return held !== undefined && add(listNodes(held), path)
      })

  const fits = add(listNodes(item), [])
  return fits && columns.length > 0 && columns.length <= MAX_COLUMNS ? columns : undefined
}
