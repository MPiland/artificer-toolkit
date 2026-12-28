import type { CampaignContentShareDto } from '@artificer-toolkit/schema/api/campaignCore'
import { presentAuthoredSnapshotText } from '@artificer-toolkit/shared/campaign/textPolicy'
import {
  BACKGROUND_NODE_MAP,
  CLASS_NODE_MAP,
  CREATURE_NODE_MAP,
  EQUIPMENT_NODE_MAP,
  FEAT_NODE_MAP,
  RACE_NODE_MAP,
  SPELL_NODE_MAP,
  VEHICLE_NODE_MAP
} from '@artificer-toolkit/shared/subjects/maps'
import type { RuntimeNodeMap } from '@artificer-toolkit/shared/utils'
import type { Doc } from '../_generated/dataModel'

const campaignContentNodeMaps = {
  BACKGROUND: BACKGROUND_NODE_MAP,
  CLASS: CLASS_NODE_MAP,
  CREATURE: CREATURE_NODE_MAP,
  EQUIPMENT: EQUIPMENT_NODE_MAP,
  FEAT: FEAT_NODE_MAP,
  RACE: RACE_NODE_MAP,
  SPELL: SPELL_NODE_MAP,
  VEHICLE: VEHICLE_NODE_MAP
} satisfies Record<CampaignContentShareDto['subjectKind'], RuntimeNodeMap>

/** A shared document as the Campaign's members read it: its prose follows the Campaign's maturity setting. */
export function presentCampaignContent(
  campaign: Doc<'campaigns'>,
  subjectKind: CampaignContentShareDto['subjectKind'],
  document: unknown
) {
  return presentAuthoredSnapshotText(
    document,
    campaignContentNodeMaps[subjectKind],
    campaign.contentMaturity
  )
}
