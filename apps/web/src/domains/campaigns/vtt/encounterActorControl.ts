import { actorOwnerChain } from '@artificer-toolkit/shared/campaign/actorOwnership'
import type { CampaignDetailDto } from '@artificer-toolkit/schema/api/campaignCore'
import type { EncounterPlayerProjectionDto } from '@artificer-toolkit/schema/api/encounters'
import { attachedCharacters } from '../campaignCharacters'

type EncounterActor = Pick<
  EncounterPlayerProjectionDto['actors'][number],
  'controllerUserIds' | 'id' | 'kind' | 'owner' | 'sourceId'
>

type Membership = Pick<
  CampaignDetailDto['memberships'][number],
  'activeCharacter' | 'benchedCharacters' | 'userId'
>

/**
 * Whether the table waits on this viewer to answer for an actor: a player for the actors they act
 * for, the GM for those no player acts for. The GM may still answer for the others.
 */
export function answersForEncounterActor(
  campaign: Pick<CampaignDetailDto, 'activeCharacter' | 'benchedCharacters' | 'role'> & {
    memberships: readonly Membership[]
  },
  currentUserId: string,
  actor: EncounterActor,
  actors: readonly EncounterActor[]
): boolean {
  if (campaign.role !== 'OWNER') return isEncounterActorMine(campaign, currentUserId, actor, actors)
  return !campaign.memberships.some(
    ({ activeCharacter, benchedCharacters, userId }) =>
      userId !== currentUserId &&
      isEncounterActorMine(
        { activeCharacter, benchedCharacters, role: 'PLAYER' },
        userId,
        actor,
        actors
      )
  )
}

/**
 * Whether the viewer may act for a Run actor (ADR 0034 decision 1): the GM acts for everyone, a
 * player for actors the GM granted them and for any Character of their own (active or benched), and for a summon,
 * pet or companion whose owner chain reaches one of those (D200). The server enforces the same
 * predicate; this only decides which controls to offer.
 */
export function isEncounterActorMine(
  campaign: Pick<CampaignDetailDto, 'activeCharacter' | 'benchedCharacters' | 'role'>,
  currentUserId: string,
  actor: EncounterActor,
  actors: readonly EncounterActor[]
): boolean {
  return (
    campaign.role === 'OWNER' ||
    actorOwnerChain(actor, (id) => actors.find((candidate) => candidate.id === id)).some(
      (candidate) =>
        candidate.controllerUserIds.includes(currentUserId) ||
        (candidate.kind === 'CHARACTER' &&
          candidate.sourceId !== null &&
          attachedCharacters(campaign).some((character) => character.id === candidate.sourceId))
    )
  )
}
