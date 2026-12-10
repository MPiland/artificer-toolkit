import type { RuntimeNodeMap } from '../../utils/nodeDefinition.js'
import { profanityMatcher } from '../moderation/profanityMatcher.js'

export type CampaignContentMaturity = 'STANDARD' | 'MATURE'

// Masking is pure in its text, and a Sheet write presents the same few hundred labels in every
// panel for every viewer, so each distinct text runs the matcher once (RELIABILITY-21.16).
const MASKED_TEXT_LIMIT = 1024
const maskedPlainText = new Map<string, string>()

// Underscores, hyphens and lower-to-upper case changes join words without a space (`ass_muncher`,
// `AssMuncher`), so each part is matched on its own as well as the whole text, like the username
// parts (usernameModerationCandidates). Only the matched term is masked in the original text.
const wordBreak = /[_-]|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/

/** Matched spans of the whole text and of each joined part, sorted by start. */
function profanitySpans(value: string): { startIndex: number; endIndex: number }[] {
  const spans: { startIndex: number; endIndex: number }[] = [
    ...profanityMatcher.getAllMatches(value, true)
  ]
  const parts = value.split(wordBreak)
  if (parts.length > 1) {
    let offset = 0
    for (const part of parts) {
      for (const { startIndex, endIndex } of profanityMatcher.getAllMatches(part, true)) {
        spans.push({ startIndex: startIndex + offset, endIndex: endIndex + offset })
      }
      const separatorLength = /[_-]/.test(value[offset + part.length] ?? '') ? 1 : 0
      offset += part.length + separatorLength
    }
  }
  return spans.sort((a, b) => a.startIndex - b.startIndex)
}

/** Replaces each matched span with `****`. Matches are sorted by start; an overlapping one extends the span. */
export function maskStandardPlainText(value: string): string {
  const cached = maskedPlainText.get(value)
  if (cached !== undefined) return cached
  let masked = ''
  let cursor = 0
  for (const { startIndex, endIndex } of profanitySpans(value)) {
    if (startIndex >= cursor) masked += `${value.slice(cursor, startIndex)}****`
    cursor = Math.max(cursor, endIndex + 1)
  }
  masked += value.slice(cursor)
  if (maskedPlainText.size >= MASKED_TEXT_LIMIT) maskedPlainText.clear()
  maskedPlainText.set(value, masked)
  return masked
}

export function maskStandardRichText(value: string): string {
  return value
    .split(/(<[^>]*>)/g)
    .map((part) => (part.startsWith('<') ? part : maskStandardPlainText(part)))
    .join('')
}

export function presentCampaignPlainText(value: string, maturity: CampaignContentMaturity): string {
  return maturity === 'STANDARD' ? maskStandardPlainText(value) : value
}

export function presentCampaignRichText(value: string, maturity: CampaignContentMaturity): string {
  return maturity === 'STANDARD' ? maskStandardRichText(value) : value
}

const structuralTextKeys = new Set([
  'id',
  'kind',
  'code',
  'formula',
  'expression',
  'url',
  'href',
  'userId',
  'systemId'
])

function isDisplayTextKey(key: string): boolean {
  return !structuralTextKeys.has(key) && !key.endsWith('Id') && !key.endsWith('Ids')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function maskNodeMapValue(value: unknown, nodeMap: RuntimeNodeMap): unknown {
  if (!isRecord(value)) return value
  const presented: Record<string, unknown> = { ...value }
  const keyedEntry = nodeMap.keyedBy?.entry
  if (keyedEntry?.kind === 'GROUP') {
    const childMap = typeof keyedEntry.nodes === 'function' ? keyedEntry.nodes() : keyedEntry.nodes
    for (const [key, current] of Object.entries(presented))
      presented[key] = maskNodeMapValue(current, childMap)
  }

  for (const node of Object.values(nodeMap.nodes)) {
    const key = String(node.path[0])
    const current = presented[key]
    if (node.kind === 'INPUT') {
      if (typeof current !== 'string' || !isDisplayTextKey(key)) continue
      if (node.type === 'TEXT') presented[key] = maskStandardPlainText(current)
      if (node.type === 'RICH_TEXT') presented[key] = maskStandardRichText(current)
      continue
    }

    const childMap = typeof node.nodes === 'function' ? node.nodes() : node.nodes
    if (node.groupKind === 'ARRAY' && Array.isArray(current)) {
      presented[key] = current.map((item) => maskNodeMapValue(item, childMap))
    } else if (node.groupKind === 'OBJECT' && isRecord(current)) {
      presented[key] = maskNodeMapValue(current, childMap)
    }
  }

  return presented
}

export function presentAuthoredSnapshotText(
  snapshot: unknown,
  nodeMap: RuntimeNodeMap,
  maturity: CampaignContentMaturity
): unknown {
  return maturity === 'STANDARD' ? maskNodeMapValue(snapshot, nodeMap) : snapshot
}
