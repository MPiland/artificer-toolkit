import type { CampaignInviteTarget } from '@artificer-toolkit/schema/api/campaignCore'
import type { SocialListingDto } from '@artificer-toolkit/schema/api/socialHub'

export type InviteDestination = { name: string; target: CampaignInviteTarget }

/** Why the Invite player action is off, in a short label and a longer how-to behind a help icon. */
export type InviteUnavailable = { label: string; help: string }

const fromCampaign =
  'To invite a player without a listing, use Invite player in the Campaign Party.'

const listingUnavailable = {
  DRAFT: {
    label: 'Draft listing',
    help: `A draft listing is hidden from players, so it cannot send invitations. Open it with Save and open on the Listing tab. ${fromCampaign}`
  },
  CLOSED: {
    label: 'Closed listing',
    help: `A closed listing cannot send invitations. On the Listing tab, use Return to draft, then Save and open. ${fromCampaign}`
  },
  HIDDEN: {
    label: 'Hidden listing',
    help: `Moderation has hidden this listing, so it cannot send invitations. ${fromCampaign}`
  }
} satisfies Record<string, InviteUnavailable>

/** A listing invites into its Campaign only while it is open and visible. */
export function listingInvite(
  listing: Pick<
    SocialListingDto,
    'listingPublicId' | 'version' | 'status' | 'moderationStatus' | 'title'
  >
): { destinations: InviteDestination[]; unavailable?: InviteUnavailable } {
  const destinations: InviteDestination[] = [
    {
      name: listing.title,
      target: {
        kind: 'LISTING',
        listingPublicId: listing.listingPublicId,
        expectedListingVersion: listing.version
      }
    }
  ]
  if (listing.status !== 'OPEN')
    return { destinations, unavailable: listingUnavailable[listing.status] }
  if (listing.moderationStatus === 'HIDDEN')
    return { destinations, unavailable: listingUnavailable.HIDDEN }
  return { destinations }
}

export const noActiveCampaign: InviteUnavailable = {
  label: 'No active Campaign',
  help: 'Invitations seat a player in one of your Campaigns. Archived Campaigns cannot invite. Create a Campaign to invite players.'
}
