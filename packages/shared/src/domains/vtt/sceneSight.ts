import { isScenePointExplored } from './exploration.js'
import { canLightPassBetween, SceneBarrierIndex } from './geometry.js'
import type { CampaignSceneState, SceneToken, SceneViewer } from './scene.js'
import {
  createSceneIllumination,
  requireSceneIlluminationLevel,
  type PerceptionSceneState,
  type SceneIlluminationLevel,
  type SceneZoneLight
} from './sceneCombatPerception.js'
import { createSceneEye } from './sceneEye.js'

/** What decides a player's sight beyond the Scene itself. */
export interface SceneSightContext {
  /**
   * Whether a player controls each Encounter-bound token (ADR 0034); a token absent from it is
   * unbound and follows the Scene's `controlledByUserIds`.
   */
  boundTokenControl: ReadonlyMap<string, boolean>
  illuminationLevels: readonly SceneIlluminationLevel[]
  /** The light the Encounter's placed zones shed. */
  zoneLights: readonly SceneZoneLight[]
}

export function controlsSceneToken(
  token: Pick<SceneToken, 'controlledByUserIds' | 'id'>,
  userId: string,
  boundTokenControl: ReadonlyMap<string, boolean>
): boolean {
  return boundTokenControl.get(token.id) ?? token.controlledByUserIds.includes(userId)
}

/**
 * Whether a creature is seen through any of these eyes. With fog off, light alone shows a creature,
 * as it shows the whole map; with fog on, and for every sense, walls block the view.
 */
export function createSceneSight(
  state: PerceptionSceneState & Pick<CampaignSceneState, 'fogMode'>,
  eyes: readonly SceneToken[],
  context: Pick<SceneSightContext, 'illuminationLevels' | 'zoneLights'>
): (token: SceneToken) => boolean {
  const { illuminationLevels, zoneLights } = context
  const barrierIndex = new SceneBarrierIndex(state.barriers)
  const lighting = createSceneIllumination(
    { ...state, zoneLights },
    barrierIndex,
    illuminationLevels
  )
  const views = eyes.map((eye) => createSceneEye(state.grid, eye, illuminationLevels))
  return (token) => {
    const point = token.position
    const illumination = requireSceneIlluminationLevel(
      illuminationLevels,
      lighting.at(point).illumination
    )
    const lit = illumination.renderClass !== 'DARK'
    if (views.length === 0) return lit
    const halfSize = Math.max(token.height, token.width) / 2
    return views.some(
      (eye) =>
        (lit && state.fogMode === 'OFF' && !eye.sightSuppressed) ||
        eye.feels(point, halfSize) ||
        (eye.discerns(point, illumination) &&
          canLightPassBetween(state, eye.position, point, barrierIndex))
    )
  }
}

/**
 * Which tokens a viewer is sent (D239): never a hidden one, always their own, and otherwise those on
 * explored ground that one of their tokens sees. Built once per viewer and Scene state.
 */
export function sceneTokenVisibility(
  state: Pick<CampaignSceneState, 'fogLayers' | 'fogMode' | 'map'> & PerceptionSceneState,
  viewer: SceneViewer,
  context: SceneSightContext
): (token: SceneToken) => boolean {
  if (viewer.role === 'GM') return () => true
  const own = (token: SceneToken) =>
    controlsSceneToken(token, viewer.userId, context.boundTokenControl)
  const sees = createSceneSight(
    state,
    state.tokens.filter((token) => !token.hidden && own(token)),
    context
  )
  return (token) =>
    !token.hidden &&
    (own(token) || (isScenePointExplored(state, viewer.userId, token.position) && sees(token)))
}
