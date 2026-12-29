import { describe, expect, it } from 'vitest'
import type { SceneGrid, SceneTokenSense } from '../domains/vtt/scene.js'
import {
  requireSceneIlluminationLevel,
  type SceneIlluminationLevel
} from '../domains/vtt/sceneCombatPerception.js'
import { createSceneEye, senseEffect, senseReachRadius } from '../domains/vtt/sceneEye.js'
import { darkvision, levels } from './sightFixture.js'

type Illumination = SceneIlluminationLevel['code']
const level = (code: Illumination) => requireSceneIlluminationLevel(levels, code)
const gridless: SceneGrid = { kind: 'GRIDLESS', pixelsPerUnit: 1, unit: 'FEET' }
const origin = { x: 0, y: 0 }

// A 70-wide creature, so a 65-unit sense reaches 100 from its centre.
const sight = darkvision(65)
const truesight: SceneTokenSense = { ...sight, illuminationAccess: 'MAGICAL_DARKNESS' }
const blindsight: SceneTokenSense = {
  ...sight,
  channel: 'NONVISUAL',
  illuminationAccess: 'IGNORE'
}
const tremorsense: SceneTokenSense = { ...blindsight, channel: 'VIBRATION' }
const eye = (senses: SceneTokenSense[], systemLevels = levels, sightSuppressed = false) =>
  createSceneEye(
    gridless,
    {
      height: 70,
      position: origin,
      senses,
      width: 70,
      ...(sightSuppressed ? { sightSuppressed: true as const } : {})
    },
    systemLevels
  )

describe('what one token sees', () => {
  it('tells senses apart by channel and illumination access, never by label', () => {
    const sense = (
      channel: SceneTokenSense['channel'],
      illuminationAccess: SceneTokenSense['illuminationAccess']
    ) => senseEffect({ channel, illuminationAccess }, levels)
    expect(sense('VISUAL', 'ORDINARY_DARKNESS')).toBe('DARKVISION')
    expect(sense('VISUAL', 'MAGICAL_DARKNESS')).toBe('TRUESIGHT')
    expect(sense('NONVISUAL', 'IGNORE')).toBe('BLINDSIGHT')
    expect(sense('VIBRATION', 'IGNORE')).toBe('TREMORSENSE')
    expect(sense('VISUAL', 'BRIGHT_ONLY')).toBeNull()
    expect(sense('AUDITORY', 'IGNORE')).toBeNull()
  })

  it('measures a sense reach from the footprint edge in Scene units', () => {
    const square: SceneGrid = {
      cellSize: 70,
      diagonalPolicy: 'EQUAL',
      distancePerCell: 5,
      kind: 'SQUARE',
      origin,
      unit: 'FEET'
    }
    expect(senseReachRadius(square, { height: 70, width: 70 }, darkvision(60))).toBe(875)
    expect(senseReachRadius(square, { height: 140, width: 140 }, darkvision(10))).toBe(210)
    expect(
      senseReachRadius(
        { ...gridless, pixelsPerUnit: 10 },
        { height: 40, width: 40 },
        darkvision(30)
      )
    ).toBe(320)
  })

  it('lets an unlimited sense reach any point', () => {
    const unlimited = eye([{ ...sight, range: { rangeKind: 'UNLIMITED' } }])
    expect(unlimited.discerns({ x: 100_000, y: 100_000 }, level('ORDINARY_DARKNESS'))).toBe(true)
  })

  it('sees bright or dim light at any distance without a sense, and nothing in darkness', () => {
    const plain = eye([])
    const far = { x: 100_000, y: 0 }
    expect(plain.discerns(far, level('BRIGHT'))).toBe(true)
    expect(plain.discerns(far, level('DIM'))).toBe(true)
    expect(plain.discerns({ x: 1, y: 0 }, level('ORDINARY_DARKNESS'))).toBe(false)
    expect(plain.discerns({ x: 1, y: 0 }, level('MAGICAL_DARKNESS'))).toBe(false)
  })

  it('lets darkvision see ordinary darkness only, truesight and blindsight both', () => {
    const near = { x: 50, y: 0 }
    const sees = (sense: SceneTokenSense, code: Illumination) =>
      eye([sense]).discerns(near, level(code))
    expect(sees(sight, 'ORDINARY_DARKNESS')).toBe(true)
    expect(sees(sight, 'MAGICAL_DARKNESS')).toBe(false)
    expect(sees(truesight, 'MAGICAL_DARKNESS')).toBe(true)
    expect(sees(blindsight, 'ORDINARY_DARKNESS')).toBe(true)
    expect(sees(blindsight, 'MAGICAL_DARKNESS')).toBe(true)
  })

  it('shows nothing beyond a sense reach, measured to the centre', () => {
    const all = eye([sight, truesight, blindsight])
    for (const point of [
      { x: 400, y: 0 },
      { x: 110, y: 0 },
      { x: 80, y: 80 }
    ]) {
      expect(all.discerns(point, level('ORDINARY_DARKNESS'))).toBe(false)
      expect(all.feels(point, 35)).toBe(false)
    }
  })

  it('feels a creature by tremorsense to its edge, and never shows the map by it', () => {
    const feeling = eye([tremorsense])
    expect(feeling.feels({ x: 135, y: 0 }, 35)).toBe(true)
    expect(feeling.feels({ x: 136, y: 0 }, 35)).toBe(false)
    expect(feeling.discerns({ x: 50, y: 0 }, level('ORDINARY_DARKNESS'))).toBe(false)
  })

  it('sees nothing by light while its sight is suppressed, but keeps other senses', () => {
    const near = { x: 50, y: 0 }
    expect(eye([], levels, true).discerns(near, level('BRIGHT'))).toBe(false)
    expect(eye([blindsight], levels, true).discerns(near, level('BRIGHT'))).toBe(true)
    expect(eye([tremorsense], levels, true).feels(near, 35)).toBe(true)
  })

  it("reads light and access by the System's own render class and rank", () => {
    // A System whose every darkness dispels light, and whose twilight counts as lit.
    const strict: readonly SceneIlluminationLevel[] = [
      { code: 'BRIGHT', label: 'Daylight', renderClass: 'LIT', suppressesLight: false },
      { code: 'DIM', label: 'Twilight', renderClass: 'LIT', suppressesLight: false },
      { code: 'ORDINARY_DARKNESS', label: 'Night', renderClass: 'DARK', suppressesLight: true },
      { code: 'MAGICAL_DARKNESS', label: 'Abyss', renderClass: 'DARK', suppressesLight: true }
    ]
    const strictLevel = (code: Illumination) => requireSceneIlluminationLevel(strict, code)
    expect(senseEffect(sight, strict)).toBe('DARKVISION')
    expect(senseEffect(truesight, strict)).toBe('TRUESIGHT')
    expect(eye([sight], strict).discerns(origin, strictLevel('ORDINARY_DARKNESS'))).toBe(true)
    expect(eye([sight], strict).discerns(origin, strictLevel('MAGICAL_DARKNESS'))).toBe(false)
    expect(eye([], strict).discerns(origin, strictLevel('DIM'))).toBe(true)
  })
})
