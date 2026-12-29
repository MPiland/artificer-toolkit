import { z, lazySchema } from '../zod.js'
import { postgresUuidSchema } from '../shared/postgresUuid.js'

/**
 * A creature thumbnail as inline bytes. A signed URL would carry the asset ID in its object key,
 * which leads back to the stat block the picture belongs to.
 */
export const creatureArtUrlSchema = lazySchema(() =>
  z
    .string()
    .check(z.startsWith('data:image/webp;base64,'))
    .check(z.maxLength(512 * 1024))
)

export const liveSessionCreatureArtInputSchema = lazySchema(() =>
  z.strictObject({ subjectId: postgresUuidSchema })
)
export const liveSessionCreatureArtSchema = lazySchema(() =>
  z.strictObject({ url: z.nullable(creatureArtUrlSchema) })
)
export type LiveSessionCreatureArtDto = z.infer<typeof liveSessionCreatureArtSchema>
