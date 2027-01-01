'use node'

import { v, type Infer } from 'convex/values'
import { internal } from '../_generated/api'
import { internalAction, type ActionCtx } from '../_generated/server'
import { definitionReference, position } from './retiredDefinitionRows'
import { preparedSrdManifest, storedChecksums } from './seed'

/**
 * Removes the canonical definitions the corpus no longer holds, which the seed refuses to run over.
 *
 * It is its own step before the seed, not part of it. Removing stored rows needs a person to see the
 * list and confirm it, and a seed that removed on its own would hide that in a longer run. It cannot
 * follow the seed, because the seed's audit requires the stored definitions to be exactly the corpus.
 *
 * Run without arguments to see what would go and every stored row that names it. Run with
 * `confirmedIds` to remove: it refuses while anything but content the seed is about to write again
 * names one, and while a retired definition is missing from the confirmed ids. Running it again
 * removes nothing.
 */

/**
 * `REPLACED_BY_SEED`: a canonical record whose corpus record no longer names the definition, so the
 * seed that follows clears it. `REMOVED_TOGETHER`: another retired definition. `IN_USE`: anything else.
 */
const referenceState = v.union(
  v.literal('IN_USE'),
  v.literal('REPLACED_BY_SEED'),
  v.literal('REMOVED_TOGETHER')
)
const report = v.object({
  removed: v.boolean(),
  definitions: v.array(
    v.object({
      id: v.string(),
      label: v.string(),
      family: v.string(),
      references: v.array(
        v.object({
          table: v.string(),
          id: v.string(),
          label: v.union(v.string(), v.null()),
          state: referenceState
        })
      )
    })
  )
})

async function readReferences(ctx: ActionCtx, definitionIds: string[]) {
  const found: Infer<typeof definitionReference>[] = []
  let at: Infer<typeof position> | null = { table: 0, cursor: null }
  while (at) {
    const page: { references: typeof found; next: Infer<typeof position> | null } =
      await ctx.runQuery(internal.content.retiredDefinitionRows.references, { at, definitionIds })
    found.push(...page.references)
    at = page.next
  }
  return found
}

export const run = internalAction({
  args: { confirmedIds: v.optional(v.array(v.string())) },
  returns: report,
  handler: async (ctx, { confirmedIds }): Promise<Infer<typeof report>> => {
    const manifest = preparedSrdManifest()
    const corpus = {
      SUBJECT: new Map(manifest.subjects.map((record) => [record.id, JSON.stringify(record)])),
      DEFINITION: new Map(manifest.definitions.map((record) => [record.id, JSON.stringify(record)]))
    }
    const kept = confirmedIds?.filter((id) => corpus.DEFINITION.has(id)) ?? []
    if (kept.length) throw new Error(`The corpus still holds ${kept.join(', ')}.`)

    const stored = await storedChecksums((cursor) =>
      ctx.runQuery(internal.content.import.readDefinitionChecksums, {
        contentSourceId: manifest.contentSource.id,
        paginationOpts: { numItems: 10, cursor }
      })
    )
    const retired = [...stored.keys()].filter((id) => !corpus.DEFINITION.has(id))
    if (!retired.length) return { removed: false, definitions: [] }

    const stateOf = ({
      definitionId,
      seeded
    }: Infer<typeof definitionReference>): Infer<typeof referenceState> => {
      if (!seeded) return 'IN_USE'
      if (seeded.kind === 'DEFINITION' && retired.includes(seeded.id)) return 'REMOVED_TOGETHER'
      const record = corpus[seeded.kind].get(seeded.id)
      return record !== undefined && !record.includes(definitionId) ? 'REPLACED_BY_SEED' : 'IN_USE'
    }
    const references = await readReferences(ctx, retired)
    const labels = await ctx.runQuery(internal.content.retiredDefinitionRows.labels, {
      definitionIds: retired
    })
    const definitions = labels.map((definition) => ({
      ...definition,
      references: references
        .filter(({ definitionId }) => definitionId === definition.id)
        .map((reference) => ({
          table: reference.table,
          id: reference.id,
          label: reference.label,
          state: stateOf(reference)
        }))
    }))
    if (!confirmedIds) return { removed: false, definitions }

    const unconfirmed = retired.filter((id) => !confirmedIds.includes(id))
    if (unconfirmed.length)
      throw new Error(
        `These definitions are retired too and not confirmed: ${unconfirmed.join(', ')}.`
      )
    const inUse = definitions.flatMap(({ label, references: rows }) =>
      rows
        .filter(({ state }) => state === 'IN_USE')
        .map(({ table, id }) => `${label}: ${table} ${id}`)
    )
    if (inUse.length)
      throw new Error(
        `Nothing was removed: ${inUse.length} stored rows still name a retired definition. ${inUse.slice(0, 20).join('; ')}.`
      )
    await ctx.runMutation(internal.content.retiredDefinitionRows.remove, { definitionIds: retired })
    return { removed: true, definitions }
  }
})
