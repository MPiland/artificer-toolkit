import { z, lazySchema } from '../zod.js'
import {
  campaignCharacterControllerUserIdsSchema,
  campaignDetailDtoSchema,
  campaignRoleDtoSchema,
  campaignInviteDtoSchema
} from '../api/campaignCore.js'
import { timestampSchema, uuidSchema, versionSchema } from '../api/campaignContractSchemas.js'

export const campaignStoredRecordSchema = lazySchema(() =>
  z.extend(
    z.omit(campaignDetailDtoSchema, {
      role: true,
      memberCount: true,
      playerCount: true,
      capabilities: true,
      activeCharacter: true,
      benchedCharacters: true,
      memberships: true,
      rollModes: true,
      version: true,
      updatedAt: true
    }),
    { ownerUserId: uuidSchema }
  )
)

/**
 * A Campaign's frequently written fields, one row per Campaign (D216). Departures, unshares and
 * notebook writes advance this row instead of `campaigns`, so a read of the root does not rerun.
 */
export const campaignStoredRevisionSchema = lazySchema(() =>
  z.strictObject({
    campaignId: uuidSchema,
    version: versionSchema,
    updatedAt: timestampSchema,
    /** Changes on every notebook section write; a copy aborts when it moves. */
    notebookRevision: z.nullable(uuidSchema)
  })
)

export const campaignStoredMembershipSchema = lazySchema(() =>
  z.strictObject({
    campaignId: uuidSchema,
    userId: uuidSchema,
    role: campaignRoleDtoSchema,
    status: z.enum(['ACTIVE', 'LEFT']),
    accessStartedAt: timestampSchema,
    joinedAt: timestampSchema,
    leftAt: z.nullable(timestampSchema)
  })
)

export const campaignStoredAssignmentSchema = lazySchema(() =>
  z.strictObject({
    campaignId: uuidSchema,
    userId: uuidSchema,
    characterId: uuidSchema,
    assignedAt: timestampSchema,
    /** The one attached Character the player plays at the table; the rest are benched (D236). */
    active: z.boolean(),
    /** Players the GM gave control of the Character; absent means none (SCENE-5.1, D162). */
    controllerUserIds: z.optional(campaignCharacterControllerUserIdsSchema)
  })
)

/**
 * A player's one open ask to make a benched Character active while their Active Character fights in
 * an ACTIVE Run (D236). The GM approves or declines; the request goes with either Character, the
 * player's membership or the Run.
 */
export const campaignStoredActiveCharacterRequestSchema = lazySchema(() =>
  z.strictObject({
    id: uuidSchema,
    campaignId: uuidSchema,
    userId: uuidSchema,
    fromCharacterId: uuidSchema,
    toCharacterId: uuidSchema,
    encounterId: uuidSchema,
    requestedAt: timestampSchema
  })
)

export const campaignStoredOwnershipTransferSchema = lazySchema(() =>
  z.strictObject({
    campaignId: uuidSchema,
    fromUserId: uuidSchema,
    toUserId: uuidSchema,
    expiresAt: timestampSchema
  })
)

export const campaignStoredInviteSchema = lazySchema(() =>
  z.extend(
    z.omit(campaignInviteDtoSchema, {
      invitePublicId: true,
      listingPublicId: true,
      listingTitle: true,
      hostProfilePublicId: true,
      hostUsername: true
    }),
    {
      id: uuidSchema,
      campaignId: uuidSchema,
      /** The listing the invitation was sent from; null when it invites to the Campaign itself. */
      listingId: z.nullable(uuidSchema),
      createdBy: uuidSchema,
      recipientUserId: uuidSchema,
      listingVersion: z.nullable(z.number().check(z.int()).check(z.nonnegative())),
      revokedAt: z.nullable(timestampSchema),
      expiredAt: z.nullable(timestampSchema),
      blockGeneration: z.optional(z.number().check(z.int()).check(z.nonnegative())),
      listingGeneration: z.optional(z.number().check(z.int()).check(z.nonnegative())),
      ownerProfileGeneration: z.optional(z.number().check(z.int()).check(z.nonnegative())),
      participantProfileGeneration: z.optional(z.number().check(z.int()).check(z.nonnegative())),
      /** Sent to an email address: hidden from the host, who never learns who holds the address. */
      addressedByEmail: z.optional(z.literal(true)),
      updatedAt: timestampSchema
    }
  )
)

/**
 * An invitation sent to an email address that has no verified account yet. It holds only the
 * address's SHA-256 digest and becomes a `campaignInvites` row when an account verifies it.
 */
export const campaignStoredEmailInviteSchema = lazySchema(() =>
  z.strictObject({
    campaignId: uuidSchema,
    listingId: z.nullable(uuidSchema),
    createdBy: uuidSchema,
    emailDigest: z.string().check(z.regex(/^[a-f0-9]{64}$/)),
    expiresAt: timestampSchema,
    createdAt: timestampSchema
  })
)
