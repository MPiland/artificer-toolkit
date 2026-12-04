import { makeFunctionReference } from 'convex/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { z } from 'zod'
import { authEmailDeliveryInputSchema } from '@artificer-toolkit/schema/api/auth'
import type {
  CampaignDetailDto,
  CampaignInviteDto,
  CreateCampaignInviteInput,
  campaignInviteVersionInputSchema,
  createCampaignEmailInviteInputSchema
} from '@artificer-toolkit/schema/api/campaignCore'
import type {
  SocialInvitationListInput,
  SocialInvitationPage,
  SocialListingInvitationListInput,
  SocialListingInvitationPublicIdInput
} from '@artificer-toolkit/schema/api/socialAdmissionLists'
import { fixture } from '../../tests/fixtures/socialWriters'
import { exhaustSocialRateLimit } from '../../tests/fixtures/socialRateLimits'
import { components, internal } from '../_generated/api'
import { invitationEmailDigest } from './invitationDelivery'

const create = makeFunctionReference<'mutation', CreateCampaignInviteInput, CampaignInviteDto>(
  'social/invitations:create'
)
const createForEmail = makeFunctionReference<
  'mutation',
  z.input<typeof createCampaignEmailInviteInputSchema>,
  null
>('social/invitations:createForEmail')
const accept = makeFunctionReference<
  'mutation',
  z.input<typeof campaignInviteVersionInputSchema>,
  CampaignDetailDto
>('social/invitations:accept')
const decline = makeFunctionReference<
  'mutation',
  z.input<typeof campaignInviteVersionInputSchema>,
  CampaignInviteDto
>('social/invitations:decline')
const listReceivedInvitations = makeFunctionReference<
  'query',
  SocialInvitationListInput,
  SocialInvitationPage
>('social/admissionLists:listReceivedInvitations')
const listListingInvitations = makeFunctionReference<
  'query',
  SocialListingInvitationListInput,
  SocialInvitationPage
>('social/admissionLists:listListingInvitations')
const getForListing = makeFunctionReference<
  'query',
  SocialListingInvitationPublicIdInput,
  CampaignInviteDto
>('social/invitationReads:getForListing')
const issueAccountInvitation = makeFunctionReference<
  'action',
  { email: string; expiresAt: number },
  null
>('authInvitationActions:issue')

afterEach(() => {
  vi.useRealTimers()
})

type Base = Awaited<ReturnType<typeof fixture>>

const target = (base: Base) => ({
  target: {
    kind: 'LISTING' as const,
    listingPublicId: base.listing.listingPublicId,
    expectedListingVersion: base.listing.version
  }
})
const pending = () => ({
  group: 'PENDING' as const,
  paginationOpts: { cursor: null, numItems: 10 },
  asOf: new Date().toISOString()
})
const received = async (caller: Base['owner']['caller']) =>
  (await caller.query(listReceivedInvitations, pending())).page
const hostList = async (base: Base) =>
  (
    await base.owner.caller.query(listListingInvitations, {
      ...pending(),
      listingPublicId: base.listing.listingPublicId
    })
  ).page
const emailInvites = (base: Base) =>
  base.t.run((ctx) => ctx.db.query('campaignEmailInvites').collect())
const scheduledArgs = (base: Base) =>
  base.t.run(async (ctx) =>
    (await ctx.db.system.query('_scheduled_functions').collect()).map((job) => job.args[0])
  )
const accountInvitationEmails = async (base: Base, email: string) =>
  (await scheduledArgs(base))
    .map((args) => authEmailDeliveryInputSchema.safeParse(args))
    .flatMap((parsed) => (parsed.success ? [parsed.data] : []))
    .filter((parsed) => parsed.action === 'invite' && parsed.recipient === email)

/** Runs the scheduled account invitation for an address and returns the token its email carries. */
async function issueSignUpLink(base: Base, email: string) {
  const [waiting] = await emailInvites(base)
  const args = { email, expiresAt: Date.parse(waiting!.expiresAt) }
  // The account invitation token is minted in the action, so it never sits in scheduler args.
  expect(await scheduledArgs(base)).toContainEqual(args)
  await base.t.action(issueAccountInvitation, args)
  const [delivery] = await accountInvitationEmails(base, email)
  if (!delivery) throw new Error('Missing account invitation email.')
  const token = new URLSearchParams(new URL(delivery.actionUrl).hash.slice(1)).get('token')
  if (!token) throw new Error('Missing account invitation token.')
  return token
}

/** Signs in an account that was created outside the fixture, as the web app would after sign-up. */
async function signIn(base: Base, email: string) {
  const user = await base.t.run((ctx) =>
    ctx.runQuery(components.betterAuth.adapter.findOne, {
      model: 'user',
      where: [{ field: 'email', value: email }]
    })
  )
  if (!user) throw new Error('Missing signed-up account.')
  const session = await base.t.run((ctx) =>
    ctx.runMutation(components.betterAuth.adapter.create, {
      input: {
        model: 'session',
        data: {
          userId: user._id,
          token: crypto.randomUUID(),
          expiresAt: Date.now() + 60 * 60_000,
          createdAt: Date.now(),
          updatedAt: Date.now()
        }
      }
    })
  )
  return base.t.withIdentity({ subject: user._id, sessionId: session._id })
}

describe('Social invitations by username', () => {
  it('invites an account that never opened the Social Hub', async () => {
    const base = await fixture()
    const fresh = await base.addActor('FreshPlayer')
    const invitation = await base.owner.caller.mutation(create, {
      ...target(base),
      username: 'FreshPlayer'
    })
    expect(invitation).toMatchObject({ status: 'PENDING' })
    expect(await received(fresh.caller)).toEqual([
      expect.objectContaining({ invitePublicId: invitation.invitePublicId })
    ])
  })

  it('refuses an unknown username as domain-rejection data that suggests an email invitation', async () => {
    const base = await fixture()
    const before = await base.snapshot()
    await expect(
      base.owner.caller.mutation(create, { ...target(base), username: 'NobodyByThatName' })
    ).rejects.toMatchObject({
      data: {
        code: 'DOMAIN_REJECTED',
        reason: 'SOCIAL_REFUSED',
        message: 'No account has that username. Check the spelling, or invite them by email.'
      }
    })
    expect(await base.snapshot()).toEqual(before)
  })
})

describe('Social invitations by email', () => {
  it('delivers to an existing account while the host learns nothing about the address', async () => {
    const base = await fixture()
    const player = await base.addActor('emailplayer')
    expect(
      await base.owner.caller.mutation(createForEmail, {
        ...target(base),
        email: 'EmailPlayer@example.invalid'
      })
    ).toBeNull()
    const [invitation] = await received(player.caller)
    expect(invitation).toMatchObject({ listingPublicId: base.listing.listingPublicId })
    expect(await emailInvites(base)).toEqual([])
    expect(await hostList(base)).toEqual([])
    await expect(
      base.owner.caller.query(getForListing, {
        listingPublicId: base.listing.listingPublicId,
        invitePublicId: invitation!.invitePublicId,
        asOf: new Date().toISOString()
      })
    ).rejects.toThrow('Social invitation not found.')
    // A repeat answers the same way, though the address already holds a pending invitation.
    expect(
      await base.owner.caller.mutation(createForEmail, {
        ...target(base),
        email: 'emailplayer@example.invalid'
      })
    ).toBeNull()
    expect(await received(player.caller)).toHaveLength(1)

    await player.caller.mutation(decline, {
      invitePublicId: invitation!.invitePublicId,
      expectedVersion: invitation!.version
    })
    const decisions = await base.t.run(async (ctx) =>
      (await ctx.db.query('notificationDeliveryIntents').collect()).filter(
        (intent) => intent.data?.kind === 'SOCIAL_INVITATION_DECIDED'
      )
    )
    expect(decisions).toEqual([])
  })

  it('invites an address with no account to sign up, then binds the invitation to the new account', async () => {
    const base = await fixture()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const email = 'new.player@example.invalid'
    expect(await base.owner.caller.mutation(createForEmail, { ...target(base), email })).toBeNull()
    const waiting = await emailInvites(base)
    expect(waiting).toEqual([
      expect.objectContaining({
        listingId: base.listing.listingPublicId,
        createdBy: base.owner.userId,
        emailDigest: invitationEmailDigest(email)
      })
    ])
    expect(JSON.stringify(waiting)).not.toContain('new.player')
    const token = await issueSignUpLink(base, email)

    await base.t.action(internal.authInvitationActions.redeem, {
      email,
      token,
      username: 'NewPlayer',
      password: 'invited-password-123'
    })
    expect(await emailInvites(base)).toEqual([])
    const player = await signIn(base, email)
    const [invitation] = await received(player)
    expect(invitation).toMatchObject({
      listingPublicId: base.listing.listingPublicId,
      status: 'PENDING'
    })
    expect(await hostList(base)).toEqual([])

    await player.mutation(accept, {
      invitePublicId: invitation!.invitePublicId,
      expectedVersion: invitation!.version
    })
    const memberships = await base.t.run((ctx) =>
      ctx.db
        .query('campaignMemberships')
        .filter((q) => q.eq(q.field('campaignId'), base.campaign.id))
        .collect()
    )
    expect(memberships.filter((row) => row.role === 'PLAYER')).toEqual([
      expect.objectContaining({ status: 'ACTIVE' })
    ])
  })

  it('waits for an unverified account to verify instead of sending it an account invitation', async () => {
    const base = await fixture()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const email = 'unverified@example.invalid'
    await base.t.run((ctx) =>
      ctx.runMutation(components.betterAuth.adapter.create, {
        input: {
          model: 'user',
          data: {
            name: 'Unverified',
            email,
            emailVerified: false,
            createdAt: Date.now(),
            updatedAt: Date.now()
          }
        }
      })
    )
    expect(await base.owner.caller.mutation(createForEmail, { ...target(base), email })).toBeNull()
    expect(await emailInvites(base)).toEqual([
      expect.objectContaining({ emailDigest: invitationEmailDigest(email) })
    ])
    expect(await scheduledArgs(base)).not.toContainEqual(expect.objectContaining({ email }))
  })

  it('keeps the sign-up link open past 24 hours until the invitation expires', async () => {
    const base = await fixture()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: Date.now() })
    const email = 'late.reader@example.invalid'
    const expiresAt = new Date(Date.now() + 10 * 86_400_000).toISOString()
    await base.owner.caller.mutation(createForEmail, { ...target(base), email, expiresAt })
    const token = await issueSignUpLink(base, email)

    vi.setSystemTime(new Date(Date.now() + 3 * 86_400_000))
    await base.t.action(internal.authInvitationActions.redeem, {
      email,
      token,
      username: 'LateReader',
      password: 'invited-password-123'
    })
    expect(await emailInvites(base)).toEqual([])
    expect(await received(await signIn(base, email))).toEqual([
      expect.objectContaining({ listingPublicId: base.listing.listingPublicId, status: 'PENDING' })
    ])
  })

  it('sends no sign-up link to an address that gained an account before the link was issued', async () => {
    const base = await fixture()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const email = 'raced@example.invalid'
    await base.owner.caller.mutation(createForEmail, { ...target(base), email })
    const [waiting] = await emailInvites(base)
    await base.t.run((ctx) =>
      ctx.runMutation(components.betterAuth.adapter.create, {
        input: {
          model: 'user',
          data: {
            name: 'Raced',
            email,
            emailVerified: false,
            createdAt: Date.now(),
            updatedAt: Date.now()
          }
        }
      })
    )

    await expect(
      base.t.action(issueAccountInvitation, { email, expiresAt: Date.parse(waiting!.expiresAt) })
    ).resolves.toBeNull()
    expect(await accountInvitationEmails(base, email)).toEqual([])
    expect(await emailInvites(base)).toEqual([waiting])
  })

  it('rate limits email invitations per host and drops lapsed ones', async () => {
    const base = await fixture()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: Date.now() })
    const expiresAt = new Date(Date.now() + 10_000).toISOString()
    await base.owner.caller.mutation(createForEmail, {
      ...target(base),
      email: 'lapsed@example.invalid',
      expiresAt
    })
    await exhaustSocialRateLimit(base.t, base.owner.userId, 'EMAIL_INVITE')
    await expect(
      base.owner.caller.mutation(createForEmail, {
        ...target(base),
        email: 'limited@example.invalid'
      })
    ).rejects.toThrow('Too many Social actions')
    expect(await emailInvites(base)).toEqual([
      expect.objectContaining({ emailDigest: invitationEmailDigest('lapsed@example.invalid') })
    ])

    vi.setSystemTime(new Date(Date.parse(expiresAt) + 1_000))
    await base.t.mutation(internal.notifications.delivery.dispatch, {})
    expect(await emailInvites(base)).toEqual([])
  })
})
