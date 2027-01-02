import type {
  NodeRuntimeArrayGroupNodeDto,
  NodeRuntimeNodeDto,
  NodeRuntimeResolveResponseDto
} from '@artificer-toolkit/schema/api/nodeRuntime'
import { richHtmlToPlainText } from '#app/lib/richText'
import { pluralizeLabel } from '#app/lib/pluralizeLabel'
import {
  getCollectionPresentation,
  getCollectionRowName,
  ROW_SUMMARY_FIELDS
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
  // The line is passed over where it would leave a set value unsaid.
  const read =
    written &&
    fillSummaryPattern(
      written,
      entries,
      entries.filter(({ node: entry }) => !(entry.kind === 'INPUT' && entry.authoring.quiet))
    )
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
  // An entry that holds joined lists is what they say.
  const joined = summarizeJoinedLists(list.childMapId, value, fieldName, model)
  if (joined !== undefined) return joined

  const { entries, turn, isNegated, read } = readRow(list, value, fieldName, model, title)
  if (read) {
    // Beside its title a line does not say the title again.
    const rest = title.includes(read)
      ? ''
      : read.startsWith(title)
        ? read.slice(title.length).trim()
        : read
    return isNegated && rest ? `not ${rest}` : rest
  }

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
  const isUnnamed = title.startsWith(itemLabel)
  const text = (
    turn ? said.filter(({ node }) => node !== turn) : picked.length ? picked : isUnnamed ? said : []
  )
    .filter((entry) => !isSaidBy(title, entry))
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
 * What an entry does, for one that says nothing of its own beside others of its kind: the first
 * parts it holds, by their names.
 */
export function summarizeParts(
  list: NodeRuntimeArrayGroupNodeDto,
  value: unknown,
  fieldName: string,
  model: NodeRuntimeResolveResponseDto,
  title: string
): string {
  const parts = [...new Set(nameParts(list.childMapId, value, fieldName, model))].filter(
    (name) => !title.includes(name)
  )
  const named = parts.slice(0, NAMED_IN_SUMMARY).join(', ')
  return parts.length > NAMED_IN_SUMMARY ? `${named}...` : named
}

/** What the parts an entry holds are called, through the lines and wrappers on the way to them. */
function nameParts(
  mapId: string,
  value: unknown,
  fieldName: string,
  model: NodeRuntimeResolveResponseDto
): string[] {
  if (!isRecord(value)) return []
  return getScopeNodes(getResolvedAuthoringScope(model, mapId, fieldName)).flatMap((node) => {
    if (node.kind !== 'GROUP' || node.groupKind !== 'ARRAY' || !node.authoring.part) return []
    const rows = getAuthoringFieldValue(value, toAuthoringFieldName(undefined, node.path))
    if (!Array.isArray(rows)) return []
    const isPart = node.authoring.part.display === 'node'
    return rows.flatMap((row, index) => {
      const id = `${toAuthoringFieldName(fieldName, node.path)}[${index}]`
      if (!isPart) return nameParts(node.childMapId, row, id, model)
      const scope = getResolvedAuthoringScope(model, node.childMapId, id)
      return getCollectionRowName(node, row, scope) ?? []
    })
  })
}

/** Whether a title already says a value: as it reads, or each thing picked in it one by one. */
function isSaidBy(title: string, { node, text, value }: SummarizedEntry) {
  if (title.includes(text)) return true
  if (!Array.isArray(value) || !('options' in node)) return false
  return value.every((picked) => {
    const label = node.options.find((option) => option.value === String(picked))?.label
    return label !== undefined && title.includes(label)
  })
}

/**
 * A list entry's values, whether it is turned into its opposite, and its line where the list's own
 * pattern reads it whole.
 */
function readRow(
  list: NodeRuntimeArrayGroupNodeDto,
  value: unknown,
  fieldName: string,
  model: NodeRuntimeResolveResponseDto,
  title: string
) {
  const entries = summarizeEntries(list.childMapId, value, fieldName, model)
  // A choice that can turn the entry into its opposite makes it a rule, read whole.
  const turn = entries.find(({ node }) => node.kind === 'INPUT' && node.authoring.negates)?.node
  const isNegated =
    turn?.kind === 'INPUT' &&
    isRecord(value) &&
    getAuthoringFieldValue(value, toAuthoringFieldName(undefined, turn.path)) ===
      turn.authoring.negates
  const { rowSummary, summaryPattern: written } = list.authoring.collection
  const unsaid = [
    ...((rowSummary && ROW_SUMMARY_FIELDS[rowSummary]) ?? []),
    ...(list.authoring.part?.quietFields ?? [])
  ]
  // The entry already conveys what is quiet, what turns it, what its title is read from, and what
  // is drawn as a part of its own.
  const read = written
    ? fillSummaryPattern(
        written,
        entries,
        entries.filter(
          ({ node, text }) =>
            !(node.kind === 'INPUT' && node.authoring.quiet) &&
            !(node.kind === 'GROUP' && node.authoring.part) &&
            !unsaid.includes(node.path.join('.')) &&
            node !== turn &&
            text !== title
        ),
        (entry) => isSaidBy(title, entry)
      )
        // A part left out at the end of the line leaves no separator behind.
        .replace(/[\s,]+$/, '')
    : ''
  return { entries, turn, isNegated, read }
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
  if (node.authoring.collection.join) return summarizeJoined(node, rows, fieldName, model)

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

/**
 * A list that joins its entries with "or" or "and" reads by them, each through the joined lists it
 * holds down to the entries that hold none, which read with their values: "Creature Type: Undead,
 * Fiend or Size: Large".
 */
function summarizeJoined(
  list: NodeRuntimeArrayGroupNodeDto,
  rows: readonly unknown[],
  fieldName: string,
  model: NodeRuntimeResolveResponseDto
): string {
  const { itemLabel } = getCollectionPresentation(list)
  return rows
    .map((row, index) => {
      const at = `${fieldName}[${index}]`
      const held = summarizeJoinedLists(list.childMapId, row, at, model)
      if (held !== undefined) return held
      const scope = getResolvedAuthoringScope(model, list.childMapId, at)
      const title = getCollectionRowName(list, row, scope) ?? ''
      // A line its pattern reads whole stands without a name before it.
      const { isNegated, read } = readRow(list, row, at, model, title)
      if (read) return isNegated ? `not ${read}` : read
      return [title, summarizeRow(list, row, at, model, title, itemLabel)]
        .filter(Boolean)
        .join(': ')
    })
    .filter(Boolean)
    .join(joinWord(list))
}

/** What the joined lists in a record read as, or nothing where its node map holds none. */
function summarizeJoinedLists(
  mapId: string,
  value: unknown,
  fieldName: string,
  model: NodeRuntimeResolveResponseDto
): string | undefined {
  const lists = getScopeNodes(getResolvedAuthoringScope(model, mapId, fieldName)).flatMap((node) =>
    node.kind === 'GROUP' && node.groupKind === 'ARRAY' && node.authoring.collection.join
      ? [node]
      : []
  )
  if (!lists.length || !isRecord(value)) return undefined
  return lists
    .map((list) => {
      const rows = getAuthoringFieldValue(value, toAuthoringFieldName(undefined, list.path))
      return summarizeJoined(
        list,
        Array.isArray(rows) ? rows : [],
        toAuthoringFieldName(fieldName, list.path),
        model
      )
    })
    .filter(Boolean)
    .join(', ')
}
/** The word a list puts between its entries: "or" where one is enough, "and" where all are needed. */
function joinWord(node: NodeRuntimeArrayGroupNodeDto): string {
  const { join } = node.authoring.collection
  return join ? ` ${join.toLowerCase()} ` : ', '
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

/**
 * A group's authored line, or nothing while a field it names is blank. A part in square brackets is
 * left out instead while a field it names is blank, or holds the value named after its "!".
 * "{min..max}" reads two bounds as one range and needs only one of them. Lines separated by "|" are
 * tried in turn. A line that does not name every one of `mustName` is passed over, so that it never
 * hides a value. A bracketed part is also left out where `isSaid` holds for a value it names, which
 * the line is then read beside.
 */
function fillSummaryPattern(
  pattern: string,
  entries: readonly SummarizedEntry[],
  mustName: readonly SummarizedEntry[] = [],
  isSaid: (entry: SummarizedEntry) => boolean = () => false
) {
  const held = new Map(entries.map((entry) => [entry.node.path.join('.'), entry]))
  for (const line of pattern.split('|')) {
    const named = new Set<SummarizedEntry | undefined>()
    let isWhole = true
    const filled = line.split(/(\[[^\]]*\])/).map((part) => {
      const isOptional = part.startsWith('[')
      let isPartWhole = true
      const text = (isOptional ? part.slice(1, -1) : part).replace(
        /\{([\w.]+?)(?:\.\.([\w.]+))?(?::(\w+))?(?:!(\w+))?\}/g,
        (_, path: string, upper?: string, unit?: string, unsaid?: string) => {
          const entry = held.get(path)
          named.add(entry)
          let said =
            entry && String(entry.value) !== unsaid && !(isOptional && isSaid(entry))
              ? entry.text
              : ''
          if (upper) {
            const most = held.get(upper)
            named.add(most)
            said = readRange(said, most?.text ?? '')
          }
          isPartWhole &&= Boolean(said)
          if (!said || !unit) return said
          return `${said} ${said === '1' ? unit : pluralizeLabel(unit)}`
        }
      )
      if (isOptional) return isPartWhole ? text : ''
      isWhole &&= isPartWhole
      return text
    })
    if (isWhole && mustName.every((entry) => named.has(entry))) return filled.join('')
  }
  return ''
}

/** Two bounds as one range: "1 to 8", "5 or higher", "4 or lower", or "3" where they are equal. */
function readRange(least: string, most: string) {
  if (!least) return most && `${most} or lower`
  if (!most) return `${least} or higher`
  return least === most ? least : `${least} to ${most}`
}

type SummarizedEntry = { node: NodeRuntimeNodeDto; text: string; value: unknown }

/** A record's filled values as text, in reading order. */
function summarizeEntries(
  mapId: string,
  value: unknown,
  fieldName: string,
  model: NodeRuntimeResolveResponseDto
): SummarizedEntry[] {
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
    const held = getAuthoringFieldValue(value, toAuthoringFieldName(undefined, node.path))
    const text = summarizeAuthoringValue(
      node,
      held,
      toAuthoringFieldName(fieldName, node.path),
      model,
      next?.kind === 'INPUT' && next.type === 'SELECT_SINGLE'
        ? 'unit'
        : previous?.kind === 'INPUT' && previous.type === 'NUMBER'
          ? 'amount'
          : undefined
    )
    return text ? [{ node, text, value: held }] : []
  })
}
