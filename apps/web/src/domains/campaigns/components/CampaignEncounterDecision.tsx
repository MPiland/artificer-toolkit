import { useMutation } from '@tanstack/react-query'
import type { CampaignDetailDto } from '@artificer-toolkit/schema/api/campaignCore'
import type { EncounterReadDto } from '@artificer-toolkit/schema/api/encounterRead'
import type {
  EncounterCommandInputDto,
  EncounterGmProjectionDto,
  EncounterPlayerProjectionDto,
  EncounterCommandResultDto,
  PendingEncounterRuleOccurrenceSummaryDto
} from '@artificer-toolkit/schema/api/encounters'
import { CampaignTabletopDecisionDrawer } from '../vtt/CampaignTabletopDecisionDrawer'
import type { LiveSessionEncounterReadReply } from '../vtt/liveSessionClient'
import type { HeldEncounterSession } from '../vtt/useCampaignLiveSession'
import { useLatestEvidenceRoll } from '../vtt/useLatestEvidenceRoll'

export function CampaignEncounterDecision({
  connected,
  encounter,
  onResolved,
  pending,
  readEncounter,
  room,
  sendCommand,
  viewer
}: {
  connected: boolean
  encounter: EncounterGmProjectionDto | EncounterPlayerProjectionDto
  onResolved?: (result: EncounterCommandResultDto) => void
  /** The decision pending on `encounter`, read by the caller from the room or Convex. */
  pending: PendingEncounterRuleOccurrenceSummaryDto | null
  readEncounter: (read: EncounterReadDto) => Promise<LiveSessionEncounterReadReply>
  /** The room's Encounter session while it holds the Run; the evidence roll is read from it then. */
  room: HeldEncounterSession | null
  sendCommand: (command: EncounterCommandInputDto) => Promise<EncounterCommandResultDto>
  /** Who is looking: a decision opens by itself only for the one who answers. */
  viewer: { campaign: CampaignDetailDto; currentUserId: string }
}) {
  const latestRoll = useLatestEvidenceRoll({
    encounterId: pending ? encounter.id : null,
    readEncounter,
    room
  })
  const resolve = useMutation({
    mutationFn: sendCommand,
    onSuccess: (result) => onResolved?.(result)
  })

  return (
    <CampaignTabletopDecisionDrawer
      connected={connected}
      encounter={encounter}
      latestRoll={latestRoll}
      pending={pending}
      skipped={null}
      submitting={resolve.isPending}
      viewer={viewer}
      onResolve={resolve.mutateAsync}
    />
  )
}
