import { zodToConvex } from 'convex-helpers/server/zod4'
import { rejectDomain } from '@artificer-toolkit/encounter-persistence/domainRejections'
import {
  socialEligibilityDtoSchema,
  updateSocialContentPreferenceInputSchema,
  type SocialEligibilityDto
} from '@artificer-toolkit/schema/api/socialHub'
import {
  socialStoredProfileSchema,
  type SocialStoredProfile
} from '@artificer-toolkit/schema/projections/socialPersistence'
import { isAtLeast18 } from '@artificer-toolkit/shared/account/ageAttestation'
import type { MutationCtx, QueryCtx } from '../_generated/server'
import { query } from '../lib/queries'
import { mutation } from '../lib/mutations'
import { requireIdentity } from '../lib/identity'

export async function readProfile(ctx: QueryCtx, userId: string) {
  const record = await ctx.db
    .query('socialProfiles')
    .withIndex('by_userId', (q) => q.eq('userId', userId))
    .unique()
  if (!record) return null
  const { _id, _creationTime, ...stored } = record
  return { rowId: _id, profile: socialStoredProfileSchema.parse(stored) }
}

/** Every account has one Social profile from creation; the account-creation trigger calls this. */
export async function createSocialProfile(ctx: MutationCtx, userId: string) {
  const now = new Date().toISOString()
  await ctx.db.insert(
    'socialProfiles',
    socialStoredProfileSchema.parse({
      id: crypto.randomUUID(),
      userId,
      adultAttestedAt: null,
      contentPreference: 'STANDARD',
      status: 'ACTIVE',
      version: 0,
      createdAt: now,
      updatedAt: now
    })
  )
}

function eligibility(profile: SocialStoredProfile | null): SocialEligibilityDto {
  return socialEligibilityDtoSchema.parse({
    eligible: profile?.status === 'ACTIVE',
    profilePublicId: profile?.id ?? null,
    adultAttestedAt: profile?.adultAttestedAt ?? null,
    contentPreference: profile?.contentPreference ?? 'STANDARD',
    status: profile?.status ?? null
  })
}

export const getEligibility = query({
  args: () => ({}),
  returns: () => zodToConvex(socialEligibilityDtoSchema),
  handler: async (ctx): Promise<SocialEligibilityDto> => {
    const { userId } = await requireIdentity(ctx)
    return eligibility((await readProfile(ctx, userId))?.profile ?? null)
  }
})

export const updatePreference = mutation({
  args: () => ({ input: zodToConvex(updateSocialContentPreferenceInputSchema) }),
  returns: () => zodToConvex(socialEligibilityDtoSchema),
  handler: async (ctx, args): Promise<SocialEligibilityDto> => {
    const { userId } = await requireIdentity(ctx)
    const input = updateSocialContentPreferenceInputSchema.parse(args.input)
    const existing = await readProfile(ctx, userId)
    if (!existing) rejectDomain('SOCIAL_REFUSED', 'Social profile not found.')
    const now = new Date()
    let adultAttestedAt = existing.profile.adultAttestedAt
    if (input.contentPreference === 'MATURE' && adultAttestedAt === null) {
      if (!input.birthDate || !isAtLeast18(input.birthDate, now))
        rejectDomain(
          'SOCIAL_REFUSED',
          'Mature content requires confirming that you are at least 18 using your birth date.'
        )
      adultAttestedAt = now.toISOString()
    }
    const profile = socialStoredProfileSchema.parse({
      ...existing.profile,
      contentPreference: input.contentPreference,
      adultAttestedAt,
      version: existing.profile.version + 1,
      updatedAt: now.toISOString()
    })
    await ctx.db.replace(existing.rowId, profile)
    return eligibility(profile)
  }
})
