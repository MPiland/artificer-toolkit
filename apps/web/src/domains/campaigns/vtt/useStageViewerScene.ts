import { useMemo } from 'react'
import { combatPerceptionCapabilityRegistry } from '@artificer-toolkit/rules-runtime/platformPolicyModules'
import type { CampaignDetailDto } from '@artificer-toolkit/schema/api/campaignCore'
import type { EncounterSessionStateDto } from '@artificer-toolkit/schema/api/encounterData'
import type { CampaignSceneStateDto } from '@artificer-toolkit/schema/api/vttScenes'
import { withCharacterControllers } from '@artificer-toolkit/shared/campaign/characterControl'
import { projectSceneForViewer, type SceneZoneLight } from '@artificer-toolkit/shared/vtt'
import { characterControlAssignments } from './CampaignVttStage.model'
import { stageZoneLights } from './vttSceneRenderer.model'

/** The Scene the stage draws for its viewer: a GM previewing a player gets what the room sends them. */
export function useStageViewerScene({
  boundTokenControl,
  campaign: { gameSystemId, memberships, role },
  gmPreviewUserId,
  placedZones,
  scene
}: {
  boundTokenControl: ReadonlyMap<string, boolean>
  campaign: Pick<CampaignDetailDto, 'gameSystemId' | 'memberships' | 'role'>
  gmPreviewUserId: string | null
  /** The zones of the Run on this Scene; undefined when none runs here. */
  placedZones: EncounterSessionStateDto['placedZones'] | undefined
  scene: CampaignSceneStateDto | undefined
}): { renderedScene: CampaignSceneStateDto | undefined; zoneLights: SceneZoneLight[] | undefined } {
  // A Character's grantees control its linked tokens as its player does (D162).
  const controlledScene = useMemo(
    () =>
      scene && (role !== 'OWNER' || gmPreviewUserId)
        ? withCharacterControllers(scene, characterControlAssignments(memberships))
        : scene,
    [scene, role, memberships, gmPreviewUserId]
  )
  // The light the Run's placed zones shed, drawn and read for token visibility beside the Scene's own.
  const grid = scene?.grid
  const zoneLights = useMemo(
    () => (placedZones && grid ? stageZoneLights(placedZones, grid) : undefined),
    [placedZones, grid]
  )
  const renderedScene = useMemo(
    () =>
      controlledScene && role === 'OWNER' && gmPreviewUserId
        ? projectSceneForViewer(
            controlledScene,
            { role: 'PLAYER', userId: gmPreviewUserId },
            {
              boundTokenControl,
              illuminationLevels:
                combatPerceptionCapabilityRegistry.require(gameSystemId).illuminationLevels,
              zoneLights: zoneLights ?? []
            }
          )
        : controlledScene,
    [controlledScene, role, gameSystemId, gmPreviewUserId, boundTokenControl, zoneLights]
  )
  return { renderedScene, zoneLights }
}
