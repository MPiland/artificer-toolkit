'use node'

import * as zMini from 'zod/mini'

import { zodToConvex, zodToConvexFields } from 'convex-helpers/server/zod4'
import { rejectDomain } from '@artificer-toolkit/encounter-persistence/domainRejections'
import {
  authoredImageLookupSchema,
  authoredImageSaveSchema,
  avatarBindingSchema,
  type AvatarBindingDto,
  type MediaProcessClaim,
  type MediaReferencedImage
} from '@artificer-toolkit/schema/api/mediaAssets'
import {
  mediaVariantKindSchema,
  signedImageDeliveryDtoSchema,
  type SignedImageDeliveryDto
} from '@artificer-toolkit/schema/api/media'
import {
  liveSessionCreatureArtInputSchema,
  liveSessionCreatureArtSchema,
  type LiveSessionCreatureArtDto
} from '@artificer-toolkit/schema/api/liveSessionCreatureArt'
import { action } from '../lib/actions'
import { internal } from '../_generated/api'
import { internalAction } from '../_generated/server'
import { deliverReferencedImage, processImageClaim } from './imageProcessing'
import { MediaValidationError } from './processing'

export const save = action({
  args: zodToConvexFields(authoredImageSaveSchema.shape),
  returns: zodToConvex(avatarBindingSchema),
  handler: async (ctx, args): Promise<AvatarBindingDto> => {
    const claim: MediaProcessClaim = await ctx.runMutation(
      internal.media.authoredAssets.beginSave,
      authoredImageSaveSchema.parse(args)
    )
    if (claim.kind === 'CURRENT') return claim.binding
    try {
      const processed = await processImageClaim(ctx, claim.asset, claim.operation)
      return await ctx.runMutation(internal.media.imageSaves.finish, {
        assetId: claim.asset.id,
        operationId: claim.operation.id,
        ...processed
      })
    } catch (error) {
      await ctx.runMutation(internal.media.assets.failSave, {
        assetId: claim.asset.id,
        operationId: claim.operation.id
      })
      rejectDomain(
        'INVALID_INPUT',
        error instanceof MediaValidationError
          ? error.message
          : 'Could not save the image. Try again.'
      )
    }
  }
})

export const getImage = action({
  args: {
    target: zodToConvex(authoredImageLookupSchema),
    variantKind: zodToConvex(mediaVariantKindSchema)
  },
  returns: zodToConvex(zMini.nullable(signedImageDeliveryDtoSchema)),
  handler: async (ctx, { target, variantKind }): Promise<SignedImageDeliveryDto | null> => {
    const image: MediaReferencedImage | null = await ctx.runQuery(
      internal.media.authoredAssets.read,
      target
    )
    return deliverReferencedImage(ctx, image, variantKind, true)
  }
})

/** The thumbnail bytes of a creature the live room shows to a player (ADR 0035). */
export const creatureThumbnail = internalAction({
  args: zodToConvexFields(liveSessionCreatureArtInputSchema.shape),
  returns: zodToConvex(liveSessionCreatureArtSchema),
  handler: async (ctx, args): Promise<LiveSessionCreatureArtDto> => {
    const image: MediaReferencedImage | null = await ctx.runQuery(
      internal.media.authoredAssets.readForRoom,
      args
    )
    const delivery = await deliverReferencedImage(ctx, image, 'THUMBNAIL', true)
    if (!delivery) return { url: null }
    const response = await fetch(delivery.url)
    if (!response.ok) throw new Error('Stored image is unavailable.')
    const bytes = Buffer.from(await response.arrayBuffer())
    return liveSessionCreatureArtSchema.parse({
      url: `data:${delivery.mimeType};base64,${bytes.toString('base64')}`
    })
  }
})
