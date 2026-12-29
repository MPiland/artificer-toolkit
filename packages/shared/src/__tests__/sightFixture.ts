import type { SceneTokenSense } from '../domains/vtt/scene.js'
import type { SceneIlluminationLevel } from '../domains/vtt/sceneCombatPerception.js'
import type { SceneSightContext } from '../domains/vtt/sceneSight.js'

/** A test System's levels, brightest first: only its last level dispels light. */
export const levels: readonly SceneIlluminationLevel[] = [
  { code: 'BRIGHT', label: 'Lit', renderClass: 'LIT', suppressesLight: false },
  { code: 'DIM', label: 'Gloom', renderClass: 'DIM', suppressesLight: false },
  { code: 'ORDINARY_DARKNESS', label: 'Dark', renderClass: 'DARK', suppressesLight: false },
  { code: 'MAGICAL_DARKNESS', label: 'Void', renderClass: 'DARK', suppressesLight: true }
]

/** A sight context whose bound tokens have this control and whose placed zones shed this light. */
export const sightOf = (
  boundTokenControl: SceneSightContext['boundTokenControl'] = new Map(),
  zoneLights: SceneSightContext['zoneLights'] = []
): SceneSightContext => ({ boundTokenControl, illuminationLevels: levels, zoneLights })

/** Sight into ordinary darkness, ranged in Scene units. */
export const darkvision = (amount: number): SceneTokenSense => ({
  channel: 'VISUAL',
  illuminationAccess: 'ORDINARY_DARKNESS',
  label: 'Darkvision',
  range: { rangeKind: 'DISTANCE', amount },
  senseId: '00000000-0000-4000-8000-0000000000d1'
})
