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

function summarizeRecord(
  mapId: string,
  value: unknown,
  fieldName: string,
  model: NodeRuntimeResolveResponseDto,
  isRow = false
): string {
  if (!isRecord(value)) return ''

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

  return ordered
    .map((node, index) => {
      const text = summarizeAuthoringValue(
        node,
        getAuthoringFieldValue(value, toAuthoringFieldName(undefined, node.path)),
        toAuthoringFieldName(fieldName, node.path),
        model
      )
      // A row that starts with a number is keyed by it ("Level 3 8d6").
      const isRowKey = isRow && index === 0 && node.kind === 'INPUT' && node.type === 'NUMBER'
      return isRowKey && text ? `${node.label} ${text}` : text
    })
    .filter(Boolean)
    .join(' ')
}
