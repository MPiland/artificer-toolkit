import type {
  NodeRuntimeArrayGroupNodeDto,
  NodeRuntimeNodeDto,
  NodeRuntimeResolveResponseDto
} from '@artificer-toolkit/schema/api/nodeRuntime'
import { richHtmlToPlainText } from '#app/lib/richText'
import { getCollectionRowName } from '../rendering/collectionPresentation'
import { getResolvedAuthoringScope } from '../authoring-schema/resolvedAuthoringScope'
import { getAuthoringFieldValue, toAuthoringFieldName } from '../utils/pathUtils'
import { isRecord } from '../utils/valueGuards'
import { getScopeNodes } from './authoringCanvasModel'

/**
 * Reads a field's value back as short text, using the labels its resolved node map gives it. Prose is
 * never quoted, only said to be there. A group of single values reads them back, such as "1 round";
 * one holding anything larger names what is set in it.
 */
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
    if (node.type === 'RICH_TEXT') return richHtmlToPlainText(String(value)) ? 'Added' : ''
    return String(value)
  }

  if (node.groupKind === 'ARRAY') {
    return summarizeList(node, Array.isArray(value) ? value : [], fieldName, model)
  }

  const own = readOwnLabel(value)
  if (own) return own

  const entries = summarizeEntries(node.childMapId, value, fieldName, model)
  const [first] = entries
  if (first && entries.length === 1) return nameLoneValue(node.label, first.node.label, first.text)
  return entries.every((entry) => isSingleValue(entry.node))
    ? entries.map((entry) => entry.text).join(' ')
    : entries.map((entry) => entry.node.label).join(', ')
}

/** A lone value under a title, named by its field where neither the title nor the value says it. */
export function nameLoneValue(title: string, label: string, text: string): string {
  if (!text) return label
  const name = label.toLocaleLowerCase()
  const isSaid = [title, text].some((said) => said.toLocaleLowerCase().includes(name))
  return isSaid ? text : `${label} ${text}`
}

/** What a record calls itself. */
const readOwnLabel = (value: unknown) =>
  isRecord(value) && typeof value.label === 'string' ? value.label.trim() : ''

const NAMED_IN_SUMMARY = 2

/** How many rows a list holds, and what the first of them call themselves. */
function summarizeList(
  node: NodeRuntimeArrayGroupNodeDto,
  rows: readonly unknown[],
  fieldName: string,
  model: NodeRuntimeResolveResponseDto
): string {
  if (!rows.length) return ''

  const names = rows.slice(0, NAMED_IN_SUMMARY).flatMap((row, index) => {
    // The row's own label, without the level a list row shows beside it.
    const own = readOwnLabel(row)
    const scope = getResolvedAuthoringScope(model, node.childMapId, `${fieldName}[${index}]`)
    const name = own || getCollectionRowName(node, row, scope)
    return name ? [name] : []
  })
  if (!names.length) return String(rows.length)
  return `${rows.length}: ${names.join(', ')}${rows.length > NAMED_IN_SUMMARY ? '...' : ''}`
}

const isSingleValue = (node: NodeRuntimeNodeDto) =>
  node.kind === 'INPUT' && node.type !== 'RICH_TEXT'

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
