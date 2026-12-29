import type {
  CombatPerceptionChannel,
  CombatPerceptionEnvironment,
  CombatPerceptionIllumination,
  CombatPerceptionObscurement
} from './combatPerception.js'
import {
  canLightPassBetween,
  canMoveBetween,
  measureSceneDistance,
  SceneBarrierIndex,
  SceneBoundsIndex,
  sceneDistanceAsCoordinateLength,
  scenePointInPolygon,
  scenePolygonBounds,
  type SceneBounds
} from './geometry.js'
import type {
  CampaignSceneState,
  SceneGrid,
  SceneLength,
  SceneLight,
  ScenePoint,
  SceneToken
} from './scene.js'
import { SYSTEM_BASE_SQUARE_FEET } from './scene.js'
import { feetInSceneUnit, lengthMeasurementInSceneUnits } from './sceneMeasurement.js'
import type { SpatialGeometry } from './spatial.js'

/** How the canvas draws an illumination level: as lit ground, as dim light, or as darkness. */
export type SceneIlluminationRenderClass = 'LIT' | 'DIM' | 'DARK'

/**
 * One illumination level of a System (ADR 0039). A System lists its levels brightest first, so a
 * level's rank is its position and rank 0 is bright light; no light brightens a point a
 * light-suppressing level covers. The render class only draws the level.
 */
export interface SceneIlluminationLevel {
  code: CombatPerceptionIllumination
  label: string
  renderClass: SceneIlluminationRenderClass
  suppressesLight: boolean
}

export function requireSceneIlluminationLevel(
  levels: readonly SceneIlluminationLevel[],
  code: CombatPerceptionIllumination
): SceneIlluminationLevel {
  const level = levels.find((item) => item.code === code)
  if (!level) throw new Error(`The Game System does not define the illumination "${code}".`)
  return level
}

const renderClassRank: Readonly<Record<SceneIlluminationRenderClass, number>> = {
  LIT: 0,
  DIM: 1,
  DARK: 2
}

/**
 * Refuses an illumination table a Scene cannot rank: at least the two levels a light sheds, each
 * code once, brightest first by render class, and the light-suppressing levels last.
 */
export function requireSceneIlluminationLevels(levels: readonly SceneIlluminationLevel[]) {
  const { bright, dim } = sceneLightLevels(levels)
  if (new Set(levels.map(({ code }) => code)).size !== levels.length)
    throw new Error('The Game System lists an illumination level twice.')
  const misordered = levels.some((level, index) => {
    const brighter = levels[index - 1]
    return (
      brighter !== undefined &&
      (renderClassRank[level.renderClass] < renderClassRank[brighter.renderClass] ||
        (brighter.suppressesLight && !level.suppressesLight))
    )
  })
  if (misordered || bright.suppressesLight || dim.suppressesLight)
    throw new Error(
      'The Game System lists its illumination levels brightest first, light-suppressing levels last.'
    )
}

/** The levels a light's bright and dim radii shed: the System's two brightest. */
export function sceneLightLevels(levels: readonly SceneIlluminationLevel[]) {
  const [bright, dim] = levels
  if (!bright || !dim)
    throw new Error('The Game System lists fewer than the two illumination levels a light sheds.')
  return { bright, dim }
}

const obscurementRank: Readonly<Record<CombatPerceptionObscurement, number>> = {
  NONE: 0,
  LIGHT: 1,
  HEAVY: 2
}

/**
 * Light a placed zone sheds from its whole area: bright out to `brightRadius` from the area's edge,
 * dim out to `dimRadius`, in Scene coordinates. Composed at runtime from the Encounter's zones, so
 * the Scene's own lights stay the GM's (D108).
 */
export interface SceneZoneLight {
  geometry: SpatialGeometry
  brightRadius: number
  dimRadius: number
}

/**
 * The light a zone's authored lengths shed from `geometry` on `grid`, in Scene coordinates: the one
 * conversion perception, drawing and holder light all share.
 */
export function sceneZoneLight(
  geometry: SpatialGeometry,
  light: { bright: SceneLength; dimAdditional: SceneLength },
  grid: SceneGrid
): SceneZoneLight {
  const coordinates = (length: SceneLength) =>
    sceneDistanceAsCoordinateLength(grid, lengthMeasurementInSceneUnits(length, grid))
  const brightRadius = coordinates(light.bright)
  return { geometry, brightRadius, dimRadius: brightRadius + coordinates(light.dimAdditional) }
}

/** What perception reads of a Scene, with the light its placed zones shed beside its own lights. */
export type PerceptionSceneState = Pick<
  CampaignSceneState,
  'ambientIllumination' | 'barriers' | 'darknessZones' | 'doorStates' | 'grid' | 'lights' | 'tokens'
> & { zoneLights?: readonly SceneZoneLight[] }

type PerceptionSceneToken = Pick<SceneToken, 'height' | 'position' | 'width'>

/** How the canvas tints a light composed at runtime from a token or a placed zone. */
export const COMPOSED_LIGHT_PRESENTATION = { color: '#f6c56f', intensity: 0.8 } as const

function closestIntervalCoordinates(
  leftStart: number,
  leftEnd: number,
  rightStart: number,
  rightEnd: number
): readonly [number, number] {
  if (leftEnd < rightStart) return [leftEnd, rightStart]
  if (rightEnd < leftStart) return [leftStart, rightEnd]

  const sharedCoordinate = Math.max(leftStart, rightStart)
  return [sharedCoordinate, sharedCoordinate]
}

/**
 * The base square in gridless Scene units: 5 feet, or one square on a SQUARES Scene. Adding it
 * to the footprint edge gap makes adjacent 5 feet, so reach means the same on every Scene.
 */
export function gridlessBaseSquare(grid: Extract<SceneGrid, { kind: 'GRIDLESS' }>): number {
  return feetInSceneUnit(SYSTEM_BASE_SQUARE_FEET, grid.unit)
}

/**
 * Half the extent a footprint is measured from along one axis. On a square grid that is the span of
 * its occupied squares' centres, so counting squares includes the target's square (SRD: adjacent is
 * one square); a creature smaller than a square measures from its position. A gridless Scene has no
 * squares and measures from the footprint edge, then adds the base square.
 */
export function sceneFootprintMeasureHalfExtent(grid: SceneGrid, size: number): number {
  return grid.kind === 'SQUARE' ? Math.max(0, (size - grid.cellSize) / 2) : size / 2
}

function closestFootprintPoints(
  grid: SceneGrid,
  observer: PerceptionSceneToken,
  subject: PerceptionSceneToken
): readonly [ScenePoint, ScenePoint] {
  const observerHalfWidth = sceneFootprintMeasureHalfExtent(grid, observer.width)
  const observerHalfHeight = sceneFootprintMeasureHalfExtent(grid, observer.height)
  const subjectHalfWidth = sceneFootprintMeasureHalfExtent(grid, subject.width)
  const subjectHalfHeight = sceneFootprintMeasureHalfExtent(grid, subject.height)
  const observerLeft = observer.position.x - observerHalfWidth
  const observerRight = observer.position.x + observerHalfWidth
  const observerTop = observer.position.y - observerHalfHeight
  const observerBottom = observer.position.y + observerHalfHeight
  const subjectLeft = subject.position.x - subjectHalfWidth
  const subjectRight = subject.position.x + subjectHalfWidth
  const subjectTop = subject.position.y - subjectHalfHeight
  const subjectBottom = subject.position.y + subjectHalfHeight

  const [observerX, subjectX] = closestIntervalCoordinates(
    observerLeft,
    observerRight,
    subjectLeft,
    subjectRight
  )
  const [observerY, subjectY] = closestIntervalCoordinates(
    observerTop,
    observerBottom,
    subjectTop,
    subjectBottom
  )
  const observerPoint = { x: observerX, y: observerY }
  const subjectPoint = { x: subjectX, y: subjectY }
  return [observerPoint, subjectPoint]
}

export function measureSceneTokenFootprintDistance(
  grid: SceneGrid,
  observer: PerceptionSceneToken,
  subject: PerceptionSceneToken
): number {
  const [observerPoint, subjectPoint] = closestFootprintPoints(grid, observer, subject)
  const distance = measureSceneDistance(grid, observerPoint, subjectPoint)
  return grid.kind === 'GRIDLESS' ? distance + gridlessBaseSquare(grid) : distance
}

/** Whether two token footprints share any area; touching edges do not overlap. */
export function sceneTokenFootprintsOverlap(
  left: PerceptionSceneToken,
  right: PerceptionSceneToken
): boolean {
  return (
    Number.isFinite(left.width) &&
    Number.isFinite(left.height) &&
    Number.isFinite(right.width) &&
    Number.isFinite(right.height) &&
    Math.abs(left.position.x - right.position.x) < (left.width + right.width) / 2 - 1e-8 &&
    Math.abs(left.position.y - right.position.y) < (left.height + right.height) / 2 - 1e-8
  )
}

function withinLightCone(light: SceneLight, point: ScenePoint): boolean {
  if (light.kind === 'POINT' || light.angleDegrees >= 360) return true
  const direction = (light.directionDegrees * Math.PI) / 180
  const angle = Math.atan2(point.y - light.position.y, point.x - light.position.x)
  const fullCircle = Math.PI * 2
  const offset =
    ((((angle - direction + Math.PI) % fullCircle) + fullCircle) % fullCircle) - Math.PI
  return Math.abs(offset) <= (light.angleDegrees * Math.PI) / 360
}

function nearestSegmentPoint(from: ScenePoint, to: ScenePoint, point: ScenePoint): ScenePoint {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const lengthSquared = dx * dx + dy * dy
  const progress =
    lengthSquared < 1e-8
      ? 0
      : Math.min(
          1,
          Math.max(0, ((point.x - from.x) * dx + (point.y - from.y) * dy) / lengthSquared)
        )
  return { x: from.x + dx * progress, y: from.y + dy * progress }
}

/**
 * The point of a zone's area nearest `point`, where the light the zone sheds reaches it from: the
 * point itself inside the area, otherwise the nearest point on its edge (a ring's inner edge from
 * its hollow).
 */
function nearestZoneLightSource(geometry: SpatialGeometry, point: ScenePoint): ScenePoint {
  if (geometry.kind === 'POLYGON') {
    const { points } = geometry
    if (scenePointInPolygon(point, { points: [...points] })) return point
    return points
      .map((from, index) => nearestSegmentPoint(from, points[(index + 1) % points.length]!, point))
      .reduce((nearest, candidate) =>
        Math.hypot(candidate.x - point.x, candidate.y - point.y) <
        Math.hypot(nearest.x - point.x, nearest.y - point.y)
          ? candidate
          : nearest
      )
  }
  const [inner, outer] =
    geometry.kind === 'CIRCLE' ? [0, geometry.radius] : [geometry.innerRadius, geometry.outerRadius]
  const { center } = geometry
  const distance = Math.hypot(point.x - center.x, point.y - center.y)
  if (distance >= inner && distance <= outer) return point
  if (distance < 1e-8) return { x: center.x + inner, y: center.y }
  const reach = distance < inner ? inner : outer
  return {
    x: center.x + ((point.x - center.x) * reach) / distance,
    y: center.y + ((point.y - center.y) * reach) / distance
  }
}

function lightReach(light: Pick<SceneLight, 'brightRadius' | 'dimRadius'>): number {
  return Math.max(light.brightRadius, light.dimRadius)
}

function boundsAround(center: ScenePoint, radius: number): SceneBounds {
  return {
    maxX: center.x + radius,
    maxY: center.y + radius,
    minX: center.x - radius,
    minY: center.y - radius
  }
}

/** The box holding a zone's area grown by `margin`. */
function spatialGeometryBounds(geometry: SpatialGeometry, margin: number): SceneBounds {
  if (geometry.kind !== 'POLYGON')
    return boundsAround(
      geometry.center,
      margin + (geometry.kind === 'CIRCLE' ? geometry.radius : geometry.outerRadius)
    )
  const box = scenePolygonBounds({ points: [...geometry.points] })
  return {
    maxX: box.maxX + margin,
    maxY: box.maxY + margin,
    minX: box.minX - margin,
    minY: box.minY - margin
  }
}

function strongerObscurement(
  current: CombatPerceptionObscurement,
  candidate: CombatPerceptionObscurement
): CombatPerceptionObscurement {
  return obscurementRank[candidate] > obscurementRank[current] ? candidate : current
}

/**
 * A POINT light centred on each token that sheds light, its radii measured from the token's
 * footprint edge. Token lights are composed at runtime, so the Scene's own lights stay the GM's;
 * perception and drawing both add these to them (D108).
 */
export function sceneTokenLights(
  scene: Pick<CampaignSceneState, 'grid' | 'tokens'>
): readonly SceneLight[] {
  return scene.tokens.flatMap((token): SceneLight[] => {
    if (!token.light) return []
    const edge = token.width / 2
    return [
      {
        brightRadius: edge + sceneDistanceAsCoordinateLength(scene.grid, token.light.brightRadius),
        ...COMPOSED_LIGHT_PRESENTATION,
        dimRadius: edge + sceneDistanceAsCoordinateLength(scene.grid, token.light.dimRadius),
        id: `TOKEN_LIGHT:${token.id}`,
        kind: 'POINT',
        position: token.position
      }
    ]
  })
}

/** Illumination and obscurement at a Scene point. */
export interface ScenePointLighting {
  illumination: CombatPerceptionIllumination
  obscurement: CombatPerceptionObscurement
}

/** The lighting of one Scene state, prepared once so many points can be read from it. */
export interface SceneIllumination {
  at(point: ScenePoint): ScenePointLighting
  /** The boxes outside which no light reaches: only there can a dark Scene be brighter. */
  lightBounds: readonly SceneBounds[]
}

/**
 * Prepares illumination and obscurement for one Scene state (D108), ranked by the System's levels.
 * Illumination precedence: ambient light; then zones darken it (darker wins); then lights that
 * reach the point (cone, radii, barriers), the Scene's own, its tokens' and its placed zones',
 * brighten it (brighter wins); a light-suppressing level (ambient or zone) applies last and
 * replaces the result, the darkest such level winning.
 * Obscurement is the strongest zone obscurement at the point.
 */
export function createSceneIllumination(
  scene: PerceptionSceneState,
  barrierIndex: SceneBarrierIndex,
  illuminationLevels: readonly SceneIlluminationLevel[]
): SceneIllumination {
  const ranked = (code: CombatPerceptionIllumination) => {
    const level = requireSceneIlluminationLevel(illuminationLevels, code)
    return { level, rank: illuminationLevels.indexOf(level) }
  }
  sceneLightLevels(illuminationLevels)
  const ambient = ranked(scene.ambientIllumination)
  const zones = new SceneBoundsIndex(
    scene.darknessZones.map((zone) => ({
      bounds: scenePolygonBounds(zone.polygon),
      value: {
        level: zone.mechanicalIllumination ? ranked(zone.mechanicalIllumination) : null,
        zone
      }
    }))
  )
  // A point light shines from its position within its cone; a zone's light from the zone's nearest
  // point, so inside the zone the point is its own source.
  const lights = [
    ...[...scene.lights, ...sceneTokenLights(scene)].map((light) => ({
      bounds: boundsAround(light.position, lightReach(light)),
      value: {
        light,
        sourceFor: (point: ScenePoint) => (withinLightCone(light, point) ? light.position : null)
      }
    })),
    ...(scene.zoneLights ?? []).map((light) => ({
      bounds: spatialGeometryBounds(light.geometry, lightReach(light)),
      value: {
        light,
        sourceFor: (point: ScenePoint) => nearestZoneLightSource(light.geometry, point)
      }
    }))
  ]
  const lightIndex = new SceneBoundsIndex<{
    light: Pick<SceneLight, 'brightRadius' | 'dimRadius'>
    sourceFor: (point: ScenePoint) => ScenePoint | null
  }>(lights)
  return {
    lightBounds: lights.map(({ bounds }) => bounds),
    at: (point) => {
      let rank = ambient.rank
      let suppressingRank = ambient.level.suppressesLight ? ambient.rank : -1
      let obscurement: CombatPerceptionObscurement = 'NONE'
      for (const { level, zone } of zones.at(point)) {
        if (!scenePointInPolygon(point, zone.polygon)) continue
        if (level?.level.suppressesLight) suppressingRank = Math.max(suppressingRank, level.rank)
        else if (level) rank = Math.max(rank, level.rank)
        if (zone.mechanicalObscurement)
          obscurement = strongerObscurement(obscurement, zone.mechanicalObscurement)
      }
      if (suppressingRank >= 0)
        return { illumination: illuminationLevels[suppressingRank]!.code, obscurement }
      if (rank > 0)
        for (const { light, sourceFor } of lightIndex.at(point)) {
          const from = sourceFor(point)
          if (!from) continue
          // A light's bright and dim radii shed the System's two brightest levels.
          const distance = Math.hypot(point.x - from.x, point.y - from.y)
          const shed = distance <= light.brightRadius ? 0 : distance <= light.dimRadius ? 1 : rank
          if (shed < rank && canLightPassBetween(scene, from, point, barrierIndex)) rank = shed
          if (rank === 0) break
        }
      return { illumination: illuminationLevels[rank]!.code, obscurement }
    }
  }
}

/** The lighting at one Scene point; prepare a `SceneIllumination` to read many. */
export function resolveSceneIlluminationAt(
  scene: PerceptionSceneState,
  point: ScenePoint,
  barrierIndex: SceneBarrierIndex,
  illuminationLevels: readonly SceneIlluminationLevel[]
): ScenePointLighting {
  return createSceneIllumination(scene, barrierIndex, illuminationLevels).at(point)
}

/**
 * The light at a Scene point: bright light is the System's brightest level (rank 0, D193), and
 * sunlight is bright light in a daylit Scene (D189).
 */
export function resolveSceneLightAt(
  scene: PerceptionSceneState & Pick<CampaignSceneState, 'daylight'>,
  point: ScenePoint,
  barrierIndex: SceneBarrierIndex,
  illuminationLevels: readonly SceneIlluminationLevel[]
): { brightLight: boolean; daylight: boolean } {
  const { illumination } = resolveSceneIlluminationAt(
    scene,
    point,
    barrierIndex,
    illuminationLevels
  )
  const brightLight =
    requireSceneIlluminationLevel(illuminationLevels, illumination) === illuminationLevels[0]
  return { brightLight, daylight: scene.daylight && brightLight }
}

/**
 * Derives portable combat-perception environment facts from authoritative Scene state.
 * Token presentation (`hidden`), fog, labels, and viewer projections are deliberately absent.
 * Illumination/obscurement are sampled at the subject anchor; distance uses occupied footprints.
 */
export function resolveSceneCombatPerceptionEnvironment(input: {
  scene: PerceptionSceneState
  observer: PerceptionSceneToken
  subject: PerceptionSceneToken
  sharedSurface: boolean
  invisibleChannels: readonly CombatPerceptionChannel[]
  suppressedChannels: readonly CombatPerceptionChannel[]
  illuminationLevels: readonly SceneIlluminationLevel[]
}): CombatPerceptionEnvironment {
  const barrierIndex = new SceneBarrierIndex(input.scene.barriers)
  const visualLineOfSight = canLightPassBetween(
    input.scene,
    input.observer.position,
    input.subject.position,
    barrierIndex
  )
  const { illumination, obscurement } = resolveSceneIlluminationAt(
    input.scene,
    input.subject.position,
    barrierIndex,
    input.illuminationLevels
  )
  const suppressedChannels = new Set(input.suppressedChannels)
  if (!visualLineOfSight) suppressedChannels.add('VISUAL')
  return {
    distance: measureSceneTokenFootprintDistance(input.scene.grid, input.observer, input.subject),
    lineOfEffect: canMoveBetween(
      input.scene,
      input.observer.position,
      input.subject.position,
      barrierIndex
    ),
    sharedSurface: input.sharedSurface,
    illumination,
    obscurement,
    invisibleChannels: [...new Set(input.invisibleChannels)].sort(),
    suppressedChannels: [...suppressedChannels].sort()
  }
}
