import { Migrations } from '@convex-dev/migrations'
import type { SceneToken } from '@artificer-toolkit/shared/vtt/scene'
import { checksumCanonicalJson } from '@artificer-toolkit/shared/canonicalJson'
import { components, internal } from '../_generated/api'
import schema from '../schema'
import { eagerInternalMutation } from '../lib/mutations'
import { readLiveCampaignAuthority } from '../liveSessions/authorityGuard'

/**
 * D239: a Scene token no longer stores a hand-set `vision` cone; what it sees comes from light,
 * senses, conditions and walls. Removes the field from every stored token, in Scene definitions and
 * in live Scenes, and re-checksums the row. Idempotent: a token without the field is left alone. Run
 * it in a deploy with `schemaValidation: false`, because the committed schema already rejects the old
 * rows (docs/architecture/persistence.md, Scene tokens without a vision cone).
 */
const migrations = new Migrations(components.migrations, {
  schema,
  internalMutation: eagerInternalMutation
})

function withoutVision(token: SceneToken) {
  if (!('vision' in token)) return undefined
  const { vision: _vision, ...entity } = token
  return { collection: 'tokens' as const, entity }
}

export const definitionTokens = migrations.define({
  table: 'sceneDefinitionEntities',
  migrateOne: (_ctx, row) => {
    const value = row.value.collection === 'tokens' ? withoutVision(row.value.entity) : undefined
    return value && { value, checksum: checksumCanonicalJson(value) }
  }
})

/**
 * A live table checkpoints a Scene row against the checksum it last read, so its rows cannot change
 * under it. The run fails, changing nothing in that batch, until the table has released them.
 */
export const liveTokens = migrations.define({
  table: 'sceneLiveEntities',
  migrateOne: async (ctx, row) => {
    const value = row.value?.collection === 'tokens' ? withoutVision(row.value.entity) : undefined
    if (!value) return
    const scene = await ctx.db
      .query('campaignScenes')
      .withIndex('by_publicId', (q) => q.eq('id', row.sceneId))
      .unique()
    if (scene && (await readLiveCampaignAuthority(ctx, scene.campaignId)))
      throw new Error('A live table still holds this Scene; run the migration once it has closed.')
    const { _id, _creationTime, checksum: _checksum, ...content } = row
    return { value, checksum: checksumCanonicalJson({ ...content, value }) }
  }
})

export const run = migrations.runner([
  internal.scenes.tokenVisionMigration.definitionTokens,
  internal.scenes.tokenVisionMigration.liveTokens
])
