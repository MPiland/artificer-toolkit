import { sceneDistanceAsCoordinateLength, type SceneBounds } from './geometry.js'
import type { SceneGrid, ScenePoint, SceneToken, SceneTokenSense } from './scene.js'
import type { SceneIlluminationLevel } from './sceneCombatPerception.js'

/**
 * What a sense does to the picture. A sense is told apart by its channel and the System level of
 * its illumination access: sight into some darkness, or into the System's darkest level.
 */
export type SceneSenseEffect = 'BLINDSIGHT' | 'DARKVISION' | 'TREMORSENSE' | 'TRUESIGHT'

/** The System level a sense's sight reaches into, when that level is a darkness. */
function senseAccessLevel(
  sense: Pick<SceneTokenSense, 'channel' | 'illuminationAccess'>,
  illuminationLevels: readonly SceneIlluminationLevel[]
): SceneIlluminationLevel | null {
  if (sense.channel !== 'VISUAL') return null
  const access = illuminationLevels.find(({ code }) => code === sense.illuminationAccess)
  return access?.renderClass === 'DARK' ? access : null
}

export function senseEffect(
  sense: Pick<SceneTokenSense, 'channel' | 'illuminationAccess'>,
  illuminationLevels: readonly SceneIlluminationLevel[]
): SceneSenseEffect | null {
  if (sense.channel === 'NONVISUAL') return 'BLINDSIGHT'
  if (sense.channel === 'VIBRATION') return 'TREMORSENSE'
  const access = senseAccessLevel(sense, illuminationLevels)
  if (!access) return null
  return access === illuminationLevels.at(-1) ? 'TRUESIGHT' : 'DARKVISION'
}

/**
 * A sense range is measured from the footprint edge, so its radius from the centre adds half the
 * footprint. An unlimited sense has an infinite radius: it reaches all of its line of sight.
 */
export function senseReachRadius(
  grid: SceneGrid,
  token: Pick<SceneToken, 'height' | 'width'>,
  sense: Pick<SceneTokenSense, 'range'>
): number {
  if (sense.range.rangeKind === 'UNLIMITED') return Infinity
  return (
    sceneDistanceAsCoordinateLength(grid, sense.range.amount) +
    Math.max(token.height, token.width) / 2
  )
}

/** How far one of a token's senses reaches, before walls. */
export interface SceneSenseReach {
  /** The darkest System level the sense's sight reaches into; null for a sense that is not sight. */
  access: SceneIlluminationLevel | null
  effect: SceneSenseEffect
  origin: ScenePoint
  radius: number
}

/** The reach of every sense that shows a token's viewer something light does not. */
export function sceneSenseReaches(
  grid: SceneGrid,
  token: Pick<SceneToken, 'height' | 'position' | 'senses' | 'width'>,
  illuminationLevels: readonly SceneIlluminationLevel[]
): SceneSenseReach[] {
  return token.senses.flatMap((sense) => {
    const effect = senseEffect(sense, illuminationLevels)
    return effect
      ? [
          {
            access: senseAccessLevel(sense, illuminationLevels),
            effect,
            origin: token.position,
            radius: senseReachRadius(grid, token, sense)
          }
        ]
      : []
  })
}

/** One token's sight, before walls: what light and its senses would show it at a point. */
export interface SceneEye {
  position: ScenePoint
  /** Sees this point by its light or by a sense that needs a clear line to it. */
  discerns(point: ScenePoint, illumination: SceneIlluminationLevel): boolean
  /** Feels a creature of this half size through the ground, walls or not. */
  feels(point: ScenePoint, halfSize: number): boolean
  /** The boxes its senses can show it in the dark. */
  senseBounds: readonly SceneBounds[]
  sightSuppressed: boolean
}

/**
 * The one sight rule (D239). Ordinary sight has no distance limit in light and shows nothing in
 * darkness. A sense shows what it reaches: blindsight in any light, sight into darkness only where
 * it is no darker than its access level. Tremorsense feels creatures, never the map.
 */
export function createSceneEye(
  grid: SceneGrid,
  token: Pick<SceneToken, 'height' | 'position' | 'senses' | 'sightSuppressed' | 'width'>,
  illuminationLevels: readonly SceneIlluminationLevel[]
): SceneEye {
  const { position } = token
  const reaches = sceneSenseReaches(grid, token, illuminationLevels)
  const felt = reaches.filter(({ effect }) => effect === 'TREMORSENSE')
  const seen = reaches.filter(({ effect }) => effect !== 'TREMORSENSE')
  const sightSuppressed = token.sightSuppressed === true
  const rank = (level: SceneIlluminationLevel) =>
    illuminationLevels.findIndex(({ code }) => code === level.code)
  return {
    position,
    sightSuppressed,
    senseBounds: seen.map(({ radius }) => ({
      maxX: position.x + radius,
      maxY: position.y + radius,
      minX: position.x - radius,
      minY: position.y - radius
    })),
    discerns: (point, illumination) => {
      if (!sightSuppressed && illumination.renderClass !== 'DARK') return true
      const distance = Math.hypot(point.x - position.x, point.y - position.y)
      return seen.some(
        ({ access, radius }) =>
          distance <= radius && (access === null || rank(illumination) <= rank(access))
      )
    },
    // Every token is treated as standing on the ground: the Scene has no flying data.
    feels: (point, halfSize) =>
      felt.some(
        ({ radius }) => Math.hypot(point.x - position.x, point.y - position.y) - halfSize <= radius
      )
  }
}
