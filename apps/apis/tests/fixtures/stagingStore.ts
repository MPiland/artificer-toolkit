import { readFileSync } from 'node:fs'
import { brotliDecompressSync } from 'node:zlib'
import type { TableNames } from '../../convex/_generated/dataModel'

export type StoredRow = Record<string, unknown> & { _id: string }
export type StoredTables = Partial<Record<TableNames, StoredRow[]>>

/** A recorded deployment: every stored row, and the ids of what its one user made. */
export type StagingStore = {
  userId: string
  characterId: string
  homebrew: Record<string, string>
  draftId: string
  blueprintId: string
  subjectIds: string[]
  /** The Character's Sheet as the recording code read it. */
  sheet: Record<string, unknown>
  tables: StoredTables
}

/**
 * A store in the shape staging holds before the effect-shape promotion: part of the corpus of release
 * m949, seeded by the real code of m952, with what one user made in it through the product, and then
 * half of the changed records replaced by the corpus of m952, as a seed that stopped part-way leaves
 * it. No code here can write that shape again, so the file is a recording.
 */
export function readStagingStore(): StagingStore {
  const file = readFileSync(new URL('./stagingStore.json.br', import.meta.url))
  // A stored payload part is bytes, recorded as its text.
  return JSON.parse(brotliDecompressSync(file).toString('utf8'), (_key, value: unknown) => {
    if (typeof value !== 'object' || value === null) return value
    if ('$text' in value) return new TextEncoder().encode(String(value.$text)).buffer
    if ('$bytes' in value)
      return Uint8Array.from(Buffer.from(String(value.$bytes), 'base64')).buffer
    return value
  }) as StagingStore
}
