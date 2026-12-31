import type {
  NodeRuntimeArrayGroupNodeDto,
  NodeRuntimeNodeDto,
  NodeRuntimeResolveResponseDto
} from '@artificer-toolkit/schema/api/nodeRuntime'
import { richHtmlToPlainText } from '#app/lib/richText'
import { pluralizeLabel } from '#app/lib/pluralizeLabel'
import {
  getCollectionPresentation,
  getCollectionRowName
} from '../rendering/collectionPresentation'
import { getResolvedAuthoringScope } from '../authoring-schema/resolvedAuthoringScope'
import { getAuthoringFieldValue, toAuthoringFieldName } from '../utils/pathUtils'
import { isRecord } from '../utils/valueGuards'
import { getScopeNodes } from './authoringCanvasModel'

/**
 * Reads a field's value back as short text, using the labels its resolved node map gives it. Prose is
 * never quoted, only said to be there, and a switch is not read back at all: its label is a
 * question, not a value. A group reads back what is set in it, such as "1 round". `beside` says
 * what the value is read next to: a unit that follows it, or the amount it is the unit of.
 */
export function summarizeAuthoringValue(
  node: NodeRuntimeNodeDto,
  value: unknown,
  fieldName: string,
  model: NodeRuntimeResolveResponseDto,
  beside?: 'unit' | 'amount'
): string {
  if (value === undefined || value === null || value === '') return ''

  if (node.kind === 'INPUT') {
    if ('options' in node) {
      const text = (Array.isArray(value) ? value : [value])
        .map((entry) => {
          const option = node.options.find((candidate) => candidate.value === String(entry))
          // A unit reads short after its amount: "60 ft".
          return (beside === 'amount' && option?.short) || option?.label || ''
        })
        .filter(Boolean)
        .join(', ')
      // A numbered choice, such as a level, means nothing without its name, unless a unit follows.
      return node.type === 'SELECT_NUMBER' && text && beside !== 'unit'
        ? `${node.label} ${text}`
        : text
    }
    if (node.type === 'TOGGLE') return ''
    if (node.type === 'RICH_TEXT') return richHtmlToPlainText(String(value)) ? 'Added' : ''
    return String(value)
  }

  if (node.groupKind === 'ARRAY') {
    return summarizeList(node, Array.isArray(value) ? value : [], fieldName, model)
  }

  const own = readOwnLabel(value)
  if (own) return own

  const entries = summarizeEntries(node.childMapId, value, fieldName, model)
  const written = node.authoring?.summaryPattern
  const read = written && fillSummaryPattern(written, entries)
  if (read) return read
  // Values that each have a short name read by it: "STR 23, DEX 14".
  const named = entries.map(({ node: entry, text }) =>
    entry.kind === 'INPUT' && entry.authoring.short ? `${entry.authoring.short} ${text}` : ''
  )
  if (named.length && named.every(Boolean)) return named.join(', ')
  return entries.every((entry) => isSingleValue(entry.node))
    ? entries.map((entry) => entry.text).join(' ')
    : entries.map((entry) => nameValue(node.label, entry.node, entry.text)).join(', ')
}

/**
 * What tells one entry of a list from another with the same title: what was picked in it, or else,
 * under a title that only says what kind of entry it is, the first things set in it. A list whose
 * rows have a line of their own reads by that.
 */
export function summarizeRow(
  list: NodeRuntimeArrayGroupNodeDto,
  value: unknown,
  fieldName: string,
  model: NodeRuntimeResolveResponseDto,
  title: string,
  itemLabel: string
): string {
  const entries = summarizeEntries(list.childMapId, value, fieldName, model)
  const written = list.authoring.collection.summaryPattern
  const read = written && fillSummaryPattern(written, entries)
  if (read) return title.includes(read) ? '' : read

  const said = entries.filter(
    ({ node }) =>
      !(
        node.kind === 'INPUT' &&
        (node.authoring.quiet || ['TEXT', 'RICH_TEXT', 'TOGGLE'].includes(node.type))
      ) && !(node.kind === 'GROUP' && (node.authoring.apart || node.authoring.part))
  )
  const picked = said.filter(({ node }) =>
    node.kind === 'INPUT' ? node.type === 'SELECT_MULTI' : node.groupKind === 'ARRAY'
  )
  // A choice that can turn the entry into its opposite makes it a rule, read whole.
  const turn = said.find(({ node }) => node.kind === 'INPUT' && node.authoring.negates)?.node
  const isNegated =
    turn?.kind === 'INPUT' &&
    isRecord(value) &&
    getAuthoringFieldValue(value, toAuthoringFieldName(undefined, turn.path)) ===
      turn.authoring.negates
  const isUnnamed = title.startsWith(itemLabel)
  const text = (
    turn ? said.filter(({ node }) => node !== turn) : picked.length ? picked : isUnnamed ? said : []
  )
    .filter((entry) => !title.includes(entry.text))
    // Among a rule's values only a bare number needs its field to say what it is.
    .map((entry) =>
      turn && entry.node.kind === 'INPUT' && entry.node.type === 'NUMBER'
        ? nameValue(title, entry.node, entry.text)
        : entry.text
    )
    .slice(0, turn ? NAMED_IN_RULE : NAMED_IN_SUMMARY)
    .join(', ')
  return isNegated ? `not ${text}`.trim() : text
}

/**
 * A value under a title, named by its field where the value does not say what it is: a choice or a
 * bare number does not, while typed text, a list and a group of values do.
 */
export function nameValue(title: string, node: NodeRuntimeNodeDto, text: string): string {
  if (node.kind === 'GROUP' || node.type === 'TEXT') return text
  const name = node.label.toLocaleLowerCase()
  const isSaid = [title, text].some((said) => said.toLocaleLowerCase().includes(name))
  return isSaid ? text : `${toSentenceLabel(node.label)}: ${text}`
}

/** "Starts From" as "Starts from", leaving initials such as "DC" alone. */
const toSentenceLabel = (label: string) =>
  label
    .split(' ')
    .map((word, index) =>
      index && word !== word.toLocaleUpperCase() ? word.toLocaleLowerCase() : word
    )
    .join(' ')

/** What a record calls itself. */
const readOwnLabel = (value: unknown) =>
  isRecord(value) && typeof value.label === 'string' ? value.label.trim() : ''

const NAMED_IN_SUMMARY = 2
const NAMED_IN_RULE = 3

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
  if (!names.length) {
    const item = getCollectionPresentation(node).itemLabel.toLocaleLowerCase()
    return `${rows.length} ${rows.length === 1 ? item : pluralizeLabel(item)}`
  }
  // A list short enough to name in full needs no count.
  if (names.length === rows.length && rows.length <= NAMED_IN_SUMMARY) return names.join(', ')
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

/** A group's authored line, or nothing while a field it names is blank. */
function fillSummaryPattern(
  pattern: string,
  entries: readonly { node: NodeRuntimeNodeDto; text: string }[]
) {
  const texts = new Map(entries.map(({ node, text }) => [node.path.join('.'), text]))
  let isWhole = true
  const filled = pattern.replace(/\{([\w.]+)(?::(\w+))?\}/g, (_, path: string, unit?: string) => {
    const text = texts.get(path)
    isWhole &&= Boolean(text)
    if (!text || !unit) return text ?? ''
    return `${text} ${text === '1' ? unit : pluralizeLabel(unit)}`
  })
  return isWhole ? filled : ''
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

  return ordered.flatMap((node, index) => {
    const next = ordered[index + 1]
    const previous = ordered[index - 1]
    const text = summarizeAuthoringValue(
      node,
      getAuthoringFieldValue(value, toAuthoringFieldName(undefined, node.path)),
      toAuthoringFieldName(fieldName, node.path),
      model,
      next?.kind === 'INPUT' && next.type === 'SELECT_SINGLE'
        ? 'unit'
        : previous?.kind === 'INPUT' && previous.type === 'NUMBER'
          ? 'amount'
          : undefined
    )
    return text ? [{ node, text }] : []
  })
}
