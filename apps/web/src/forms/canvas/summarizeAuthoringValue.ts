import type {
  NodeRuntimeNodeDto,
  NodeRuntimeResolveResponseDto
} from '@artificer-toolkit/schema/api/nodeRuntime'
import { richHtmlToPlainText } from '#app/lib/richText'
import { getResolvedAuthoringScope } from '../authoring-schema/resolvedAuthoringScope'
import { getAuthoringFieldValue, toAuthoringFieldName } from '../utils/pathUtils'
import { isRecord } from '../utils/valueGuards'
import { getScopeNodes } from './authoringCanvasModel'

/** Reads a field's value back as short text, using the labels its resolved node map gives it. */
export function summarizeAuthoringValue(
  node: NodeRuntimeNodeDto,
  value: unknown,
  fieldName: string,
  model: NodeRuntimeResolveResponseDto
): string {
  if (value === undefined || value === null || value === '') return ''

  if (node.kind === 'INPUT') {
    if ('options' in node) {
      const text = (Array.isArray(value) ? value : [value])
        .map((entry) => node.options.find((option) => option.value === String(entry))?.label ?? '')
        .filter(Boolean)
        .join(', ')
      // A numbered choice, such as a level, means nothing without its name.
      return node.type === 'SELECT_NUMBER' && text ? `${node.label} ${text}` : text
    }
    if (node.type === 'TOGGLE') return value === true ? node.label : ''
    if (node.type === 'RICH_TEXT') return richHtmlToPlainText(String(value))
    return String(value)
  }

  if (node.groupKind === 'ARRAY') {
    const [first, ...rest] = Array.isArray(value) ? value : []
    const text = summarizeRecord(node.childMapId, first, `${fieldName}[0]`, model, true)
    return rest.length ? `${text || node.label}, +${rest.length} more` : text
  }

  return summarizeRecord(node.childMapId, value, fieldName, model)
}

/**
 * What the first row of a numbered list holds, and the number it holds it at, such as "4d6 at level
 * 1". Empty when the list's rows are not keyed by a number.
 */
export function summarizeFirstRow(
  node: NodeRuntimeNodeDto,
  value: unknown,
  fieldName: string,
  model: NodeRuntimeResolveResponseDto
): string {
  if (node.kind !== 'GROUP' || node.groupKind !== 'ARRAY' || !Array.isArray(value)) return ''

  const [key, ...held] = summarizeEntries(node.childMapId, value[0], `${fieldName}[0]`, model)
  const amount = held.map((entry) => entry.text).join(' ')
  return key?.node.kind === 'INPUT' && key.node.type === 'NUMBER' && amount
    ? `${amount} at ${key.node.label.toLocaleLowerCase()} ${key.text}`
    : ''
}

function summarizeRecord(
  mapId: string,
  value: unknown,
  fieldName: string,
  model: NodeRuntimeResolveResponseDto,
  isRow = false
): string {
  return summarizeEntries(mapId, value, fieldName, model)
    .map(({ node, text }, index) => {
      // A row that starts with a number is keyed by it ("Level 3 8d6").
      const isRowKey = isRow && index === 0 && node.kind === 'INPUT' && node.type === 'NUMBER'
      return isRowKey ? `${node.label} ${text}` : text
    })
    .join(' ')
}

/** A record's filled values as text, in reading order. */
function summarizeEntries(
  mapId: string,
  value: unknown,
  fieldName: string,
  model: NodeRuntimeResolveResponseDto
): { node: NodeRuntimeNodeDto; text: string }[] {
  if (!isRecord(value)) return []

  const nodes = getScopeNodes(getResolvedAuthoringScope(model, mapId, fieldName))
  const filled = nodes.filter((node) => {
    const entry = getAuthoringFieldValue(value, toAuthoringFieldName(undefined, node.path))
    return entry !== undefined && entry !== null
  })
  // A lone amount and its unit read amount first ("1 round"), whichever the form asks for first.
  const [first, second] = filled
  const ordered =
    filled.length === 2 &&
    first?.kind === 'INPUT' &&
    first.type === 'SELECT_SINGLE' &&
    second?.kind === 'INPUT' &&
    second.type === 'NUMBER'
      ? [second, first]
      : filled

  return ordered.flatMap((node) => {
    const text = summarizeAuthoringValue(
      node,
      getAuthoringFieldValue(value, toAuthoringFieldName(undefined, node.path)),
      toAuthoringFieldName(fieldName, node.path),
      model
    )
    return text ? [{ node, text }] : []
  })
}
