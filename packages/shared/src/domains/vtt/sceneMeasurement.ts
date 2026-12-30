import { lengthMeasurementInFeet } from '../core/measurement.js'
import type { CombatPerceptionRange } from './combatPerception.js'
import type { SceneGrid, SceneLength, SceneSenseLength } from './scene.js'
import { FEET_PER_SCENE_UNIT, METERS_PER_FOOT } from './scene.js'

/** Feet in a Scene's distance unit; a SQUARES Scene counts base squares. */
export function feetInSceneUnit(feet: number, unit: SceneGrid['unit']): number {
  return unit === 'METERS' ? feet * METERS_PER_FOOT : feet / FEET_PER_SCENE_UNIT[unit]
}

/** A distance expressed in another Scene unit; a Metres round trip of a whole-foot distance is exact. */
export function convertSceneDistance(
  amount: number,
  from: SceneGrid['unit'],
  to: SceneGrid['unit']
): number {
  const feet = from === 'METERS' ? amount / METERS_PER_FOOT : amount * FEET_PER_SCENE_UNIT[from]
  return feetInSceneUnit(feet, to)
}

/** A typed length in authoritative Scene units. Never negative. */
export function lengthMeasurementInSceneUnits(length: SceneLength, grid: SceneGrid): number {
  return feetInSceneUnit(Math.max(0, lengthMeasurementInFeet(length)), grid.unit)
}

/** A sense's range in Scene units; an unlimited range stays unlimited. */
export function senseRangeInSceneUnits(
  range: SceneSenseLength,
  grid: SceneGrid
): CombatPerceptionRange {
  return range.rangeKind === 'UNLIMITED'
    ? { rangeKind: 'UNLIMITED' }
    : { rangeKind: 'DISTANCE', amount: lengthMeasurementInSceneUnits(range, grid) }
}

/** Converts an authoritative Scene length to feet. */
export function sceneLengthInFeet(amount: number, grid: SceneGrid): number {
  return amount * FEET_PER_SCENE_UNIT[grid.unit]
}
