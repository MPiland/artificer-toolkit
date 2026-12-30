import type { SceneCurrentEntityPage } from '@artificer-toolkit/schema/api/sceneRecipient'
import { isSceneEntityVisibleToViewer } from '@artificer-toolkit/shared/vtt'
import type { CampaignSceneState, SceneViewer } from '@artificer-toolkit/shared/vtt/scene'

/**
 * Whether Convex sends one Scene entity to a viewer. Senses, conditions and carried light live in the
 * Session room, so only the room can tell which other creatures a player sees (D239): Convex sends a
 * player no token but their own.
 */
export function isSceneEntitySentToRecipient(
  state: Pick<CampaignSceneState, 'fogLayers' | 'fogMode' | 'map'>,
  viewer: SceneViewer,
  value: SceneCurrentEntityPage['page'][number]['value']
): boolean {
  return value.collection === 'tokens'
    ? viewer.role === 'GM' ||
        (!value.entity.hidden && value.entity.controlledByUserIds.includes(viewer.userId))
    : isSceneEntityVisibleToViewer(state, viewer, value)
}
