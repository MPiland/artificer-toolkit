import { Link } from '@tanstack/react-router'
import type { CampaignContentShareDto } from '@artificer-toolkit/schema/api/campaignCore'
import {
  buildBackgroundRouteParams,
  buildClassRouteParams,
  buildCreatureRouteParams,
  buildEquipmentRouteParams,
  buildFeatRouteParams,
  buildRaceRouteParams,
  buildSpellRouteParams,
  buildVehicleRouteParams
} from '#app/routing/authoredRouteParams'
import * as styles from './campaignContent.css'

/** Opens a shared record's own page. The Campaign travels in the link: its share is what grants the read. */
export function CampaignContentLink({
  campaignId,
  label,
  share: { subjectId, subjectKind }
}: {
  campaignId: string
  label: string
  share: Pick<CampaignContentShareDto, 'subjectId' | 'subjectKind'>
}) {
  const link = { children: label, className: styles.contentLink, search: { campaignId } }
  switch (subjectKind) {
    case 'BACKGROUND':
      return (
        <Link
          {...link}
          params={buildBackgroundRouteParams(subjectId, label)}
          to='/backgrounds/$backgroundPublicId/$backgroundSlug'
        />
      )
    case 'CLASS':
      return (
        <Link
          {...link}
          params={buildClassRouteParams(subjectId, label)}
          to='/classes/$classPublicId/$classSlug'
        />
      )
    case 'CREATURE':
      return (
        <Link
          {...link}
          params={buildCreatureRouteParams(subjectId, label)}
          to='/creatures/$creaturePublicId/$creatureSlug'
        />
      )
    case 'EQUIPMENT':
      return (
        <Link
          {...link}
          params={buildEquipmentRouteParams(subjectId, label)}
          to='/equipment/$equipmentPublicId/$equipmentSlug'
        />
      )
    case 'FEAT':
      return (
        <Link
          {...link}
          params={buildFeatRouteParams(subjectId, label)}
          to='/feats/$featPublicId/$featSlug'
        />
      )
    case 'RACE':
      return (
        <Link
          {...link}
          params={buildRaceRouteParams(subjectId, label)}
          to='/races/$racePublicId/$raceSlug'
        />
      )
    case 'SPELL':
      return (
        <Link
          {...link}
          params={buildSpellRouteParams(subjectId, label)}
          to='/spells/$spellPublicId/$spellSlug'
        />
      )
    case 'VEHICLE':
      return (
        <Link
          {...link}
          params={buildVehicleRouteParams(subjectId, label)}
          to='/vehicles/$vehiclePublicId/$vehicleSlug'
        />
      )
  }
}
