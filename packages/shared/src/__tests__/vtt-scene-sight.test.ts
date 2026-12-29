import { describe, expect, it } from 'vitest'

import {
  applySceneDelta,
  createUniformSceneFogLayer,
  deriveSceneExplorationPatch,
  isScenePointExplored,
  materializeCampaignScene,
  projectSceneDeltaForViewer,
  projectSceneForViewer,
  projectSceneTokenPreviewForViewer,
  type CampaignSceneState,
  type SceneAtomicDelta,
  type SceneToken,
  type SceneTokenSense
} from '../domains/vtt/index.js'
import { darkvision, levels, sightOf } from './sightFixture.js'

const uuid = (value: number) => `00000000-0000-4000-8000-${String(value).padStart(12, '0')}`
const PLAYER = uuid(1)
const HERO = uuid(2)
const GOBLIN = uuid(3)
const FAR_GOBLIN = uuid(4)
const player = { role: 'PLAYER' as const, userId: PLAYER }

function token(id: string, x: number, overrides: Partial<SceneToken> = {}): SceneToken {
  return {
    assetId: null,
    controlledByUserIds: [],
    height: 10,
    hidden: false,
    id,
    label: id,
    locked: false,
    position: { x, y: 50 },
    rotationDegrees: 0,
    senses: [],
    width: 10,
    ...overrides
  }
}

const hero = (overrides: Partial<SceneToken> = {}) =>
  token(HERO, 100, { controlledByUserIds: [PLAYER], ...overrides })

/** An unlit, unfogged 1000 x 100 ft map with the hero at 100, a goblin at 130 and one at 300. */
function night(overrides: Partial<CampaignSceneState> = {}): CampaignSceneState {
  const scene = materializeCampaignScene(
    {
      ambientIllumination: 'ORDINARY_DARKNESS',
      annotations: [],
      barriers: [],
      campaignId: uuid(10),
      darknessZones: [],
      daylight: false,
      fogMode: 'OFF',
      grid: { kind: 'GRIDLESS', pixelsPerUnit: 1, unit: 'FEET' },
      id: uuid(11),
      lights: [],
      map: { assetId: uuid(12), height: 100, tileManifestAssetId: null, width: 1000 },
      name: 'Night road',
      tokens: [hero(), token(GOBLIN, 130), token(FAR_GOBLIN, 300)],
      version: 1,
      visionRevealMode: 'ON_DRAG'
    },
    uuid(13)
  )
  return { ...scene, ...overrides }
}

const withHero = (overrides: Partial<SceneToken>, scene = night()) => ({
  ...scene,
  tokens: scene.tokens.map((entry) => (entry.id === HERO ? { ...entry, ...overrides } : entry))
})

const seenBy = (scene: CampaignSceneState, sight = sightOf()) =>
  projectSceneForViewer(scene, player, sight).tokens.map(({ id }) => id)

const wall = (x: number) => ({
  a: { x, y: 0 },
  b: { x, y: 100 },
  blocksLight: true,
  blocksMovement: true,
  id: uuid(20),
  kind: 'WALL' as const
})

const torch = (x: number) => ({
  brightRadius: 20,
  color: '#ffffff',
  dimRadius: 40,
  id: uuid(21),
  intensity: 1,
  kind: 'POINT' as const,
  position: { x, y: 50 }
})

const magicalDarkness = {
  id: uuid(22),
  mechanicalIllumination: 'MAGICAL_DARKNESS' as const,
  mechanicalObscurement: null,
  opacity: 1,
  polygon: {
    points: [
      { x: 120, y: 0 },
      { x: 140, y: 0 },
      { x: 140, y: 100 },
      { x: 120, y: 100 }
    ]
  }
}

const nonvisual = (channel: 'NONVISUAL' | 'VIBRATION', amount: number): SceneTokenSense => ({
  channel,
  illuminationAccess: 'IGNORE',
  label: channel,
  range: { rangeKind: 'DISTANCE', amount },
  senseId: uuid(30)
})

const truesight: SceneTokenSense = { ...darkvision(120), illuminationAccess: 'MAGICAL_DARKNESS' }

describe('what a player is sent of the creatures on the map (VTT_UI-10.5)', () => {
  it('withholds every creature in darkness the hero cannot see, and keeps the hero', () => {
    expect(seenBy(night())).toEqual([HERO])
    expect(JSON.stringify(projectSceneForViewer(night(), player, sightOf()))).not.toContain(GOBLIN)
  })

  it('needs no setup for a player token to see in light, at any distance (VTT_UI-10.2)', () => {
    for (const ambientIllumination of ['BRIGHT', 'DIM'] as const)
      expect(seenBy(night({ ambientIllumination }))).toEqual([HERO, GOBLIN, FAR_GOBLIN])
  })

  it('shows creatures within darkvision, measured from the edge of the token', () => {
    // The hero's edge is 5 ft from its centre, so 25 ft of darkvision reaches the goblin at 30 ft.
    expect(seenBy(withHero({ senses: [darkvision(25)] }))).toEqual([HERO, GOBLIN])
    expect(seenBy(withHero({ senses: [darkvision(24)] }))).toEqual([HERO])
  })

  it('shows a creature standing in light from any distance', () => {
    expect(seenBy(night({ lights: [torch(300)] }))).toEqual([HERO, FAR_GOBLIN])
    expect(seenBy(withHero({ light: { brightRadius: 20, dimRadius: 40 } }))).toEqual([HERO, GOBLIN])
  })

  it('shows a creature lit by a placed zone', () => {
    const zoneLight = {
      brightRadius: 5,
      color: '#ffffff',
      dimRadius: 10,
      geometry: { kind: 'CIRCLE' as const, center: { x: 300, y: 50 }, radius: 5 },
      id: uuid(23),
      intensity: 1
    }
    expect(seenBy(night(), sightOf(new Map(), [zoneLight]))).toEqual([HERO, FAR_GOBLIN])
  })

  it('hides a creature in magical darkness from light and darkvision, not from truesight or blindsight', () => {
    const scene = night({ ambientIllumination: 'BRIGHT', darknessZones: [magicalDarkness] })
    expect(seenBy(scene)).toEqual([HERO, FAR_GOBLIN])
    expect(seenBy(withHero({ senses: [darkvision(120)] }, scene))).toEqual([HERO, FAR_GOBLIN])
    expect(seenBy(withHero({ senses: [truesight] }, scene))).toEqual([HERO, GOBLIN, FAR_GOBLIN])
    expect(seenBy(withHero({ senses: [nonvisual('NONVISUAL', 30)] }, scene))).toEqual([
      HERO,
      GOBLIN,
      FAR_GOBLIN
    ])
  })

  it('stops darkvision at a wall while tremorsense feels through it', () => {
    const walled = night({ barriers: [wall(115)] })
    expect(seenBy(withHero({ senses: [darkvision(60)] }, walled))).toEqual([HERO])
    expect(seenBy(withHero({ senses: [nonvisual('VIBRATION', 60)] }, walled))).toEqual([
      HERO,
      GOBLIN
    ])
  })

  it('lets walls block the view of a lit creature only with fog on (VTT_UI-10.2)', () => {
    const lit = night({ ambientIllumination: 'BRIGHT', barriers: [wall(200)] })
    expect(seenBy(lit)).toEqual([HERO, GOBLIN, FAR_GOBLIN])
    const fogged = { ...lit, fogMode: 'PER_PLAYER' as const }
    const explored = {
      ...fogged,
      fogLayers: [createUniformSceneFogLayer(fogged, { explored: true, ownerUserId: PLAYER })]
    }
    expect(seenBy(explored)).toEqual([HERO, GOBLIN])
  })

  it('never sends a token the GM hid, and always sends the GM everything', () => {
    const scene = night({ ambientIllumination: 'BRIGHT' })
    scene.tokens[1] = { ...scene.tokens[1]!, hidden: true }
    expect(seenBy(scene)).toEqual([HERO, FAR_GOBLIN])
    expect(projectSceneForViewer(scene, { role: 'GM', userId: uuid(9) }, sightOf())).toEqual(scene)
  })

  it('sees through a token by Encounter control, not the stored list', () => {
    const scene = withHero({ senses: [darkvision(60)] })
    expect(seenBy(scene, sightOf(new Map([[HERO, false]])))).toEqual([])
    expect(seenBy(scene, sightOf(new Map([[HERO, true]])))).toEqual([HERO, GOBLIN])
  })
})

describe('while a condition blocks the sight of a token (VTT_UI-10.3)', () => {
  const blind = { sightSuppressed: true as const }
  const day = night({ ambientIllumination: 'BRIGHT' })

  it('sends only its own token and what a sense other than sight picks up', () => {
    expect(seenBy(withHero(blind, day))).toEqual([HERO])
    expect(seenBy(withHero({ ...blind, senses: [nonvisual('NONVISUAL', 30)] }, day))).toEqual([
      HERO,
      GOBLIN
    ])
    expect(seenBy(withHero({ ...blind, senses: [nonvisual('VIBRATION', 30)] }, day))).toEqual([
      HERO,
      GOBLIN
    ])
    expect(seenBy(day)).toEqual([HERO, GOBLIN, FAR_GOBLIN])
  })

  it('tells only the controller that the token cannot see', () => {
    const ally = token(uuid(5), 110, { sightSuppressed: true })
    const scene = { ...withHero(blind, day), tokens: [hero(), ally] }
    const shown = projectSceneForViewer(scene, player, sightOf()).tokens
    expect(shown.map(({ id }) => id)).toEqual([HERO, ally.id])
    expect(shown[1]).not.toHaveProperty('sightSuppressed')
    expect(projectSceneForViewer(withHero(blind, day), player, sightOf()).tokens[0]).toHaveProperty(
      'sightSuppressed',
      true
    )
  })

  it('clears no fog except by blindsight', () => {
    const fogged = { ...day, fogMode: 'PER_PLAYER' as const }
    const explore = (scene: CampaignSceneState) =>
      deriveSceneExplorationPatch(scene, { illuminationLevels: levels, ownerUserId: PLAYER })
    expect(explore(withHero(blind, fogged))).toBeNull()
    const layer = explore(withHero({ ...blind, senses: [nonvisual('NONVISUAL', 30)] }, fogged))
    if (!layer) throw new Error('Expected blindsight to explore.')
    const after = { ...fogged, fogLayers: [layer] }
    expect(isScenePointExplored(after, PLAYER, { x: 130, y: 50 })).toBe(true)
    expect(isScenePointExplored(after, PLAYER, { x: 145, y: 50 })).toBe(false)
  })
})

describe('what a change adds to and removes from the creatures a player is sent (VTT_UI-10.5)', () => {
  const change = (before: CampaignSceneState, delta: SceneAtomicDelta) =>
    projectSceneDeltaForViewer(
      before,
      applySceneDelta(before, delta, before.version + 1),
      player,
      delta,
      sightOf()
    )
  const moveTo = (tokenId: string, x: number) => ({
    kind: 'TOKEN_MOVED' as const,
    position: { x, y: 50 },
    tokenId
  })

  it('removes a creature that leaves the light and sends it again when it is lit', () => {
    const lit = night({ lights: [torch(300)] })
    expect(change(lit, moveTo(FAR_GOBLIN, 400))).toEqual({
      kind: 'TOKEN_REMOVED',
      tokenId: FAR_GOBLIN
    })
    const dark = applySceneDelta(lit, moveTo(FAR_GOBLIN, 400), 1)
    expect(change(dark, moveTo(FAR_GOBLIN, 500))).toBeNull()
    expect(change(dark, { kind: 'LIGHT_UPSERTED', light: torch(400) })).toEqual({
      kind: 'BATCH',
      deltas: [
        { kind: 'LIGHT_UPSERTED', light: torch(400) },
        { kind: 'TOKEN_UPSERTED', token: token(FAR_GOBLIN, 400) }
      ]
    })
  })

  it('adds and removes creatures as the hero walks', () => {
    const scene = withHero({ senses: [darkvision(60)] })
    expect(change(scene, moveTo(HERO, 290))).toEqual({
      kind: 'BATCH',
      deltas: [
        moveTo(HERO, 290),
        { kind: 'TOKEN_REMOVED', tokenId: GOBLIN },
        { kind: 'TOKEN_UPSERTED', token: token(FAR_GOBLIN, 300) }
      ]
    })
  })

  it("follows the Scene's light and a zone of magical darkness", () => {
    const ambient = (illumination: 'BRIGHT' | 'ORDINARY_DARKNESS') => ({
      kind: 'AMBIENT_ILLUMINATION_SET' as const,
      daylight: false,
      illumination
    })
    expect(change(night(), ambient('BRIGHT'))).toEqual({
      kind: 'BATCH',
      deltas: [
        ambient('BRIGHT'),
        { kind: 'TOKEN_UPSERTED', token: token(GOBLIN, 130) },
        { kind: 'TOKEN_UPSERTED', token: token(FAR_GOBLIN, 300) }
      ]
    })
    const day = night({ ambientIllumination: 'BRIGHT' })
    expect(change(day, ambient('ORDINARY_DARKNESS'))).toEqual({
      kind: 'BATCH',
      deltas: [
        ambient('ORDINARY_DARKNESS'),
        { kind: 'TOKEN_REMOVED', tokenId: GOBLIN },
        { kind: 'TOKEN_REMOVED', tokenId: FAR_GOBLIN }
      ]
    })
    expect(change(day, { kind: 'DARKNESS_UPSERTED', zone: magicalDarkness })).toEqual({
      kind: 'BATCH',
      deltas: [
        { kind: 'DARKNESS_UPSERTED', zone: magicalDarkness },
        { kind: 'TOKEN_REMOVED', tokenId: GOBLIN }
      ]
    })
  })

  it('reveals a creature while the hero is dragged, and none that stays unseen', () => {
    const scene = withHero({ position: { x: 280, y: 50 }, senses: [darkvision(60)] })
    const { reveal } = projectSceneTokenPreviewForViewer(scene, {
      path: [
        { x: 100, y: 50 },
        { x: 280, y: 50 }
      ],
      sight: sightOf(),
      tokenId: HERO,
      viewer: player
    })
    expect(reveal.tokens.map(({ id }) => id)).toEqual([FAR_GOBLIN])
    const blindfolded = projectSceneTokenPreviewForViewer(withHero({ senses: [] }, scene), {
      path: [
        { x: 100, y: 50 },
        { x: 280, y: 50 }
      ],
      sight: sightOf(),
      tokenId: HERO,
      viewer: player
    })
    expect(blindfolded.reveal.tokens).toEqual([])
  })
})

describe('fog clears only the ground a token sees (VTT_UI-10.6)', () => {
  const explored = (scene: CampaignSceneState, ...xs: number[]) => {
    const fogged = { ...scene, fogMode: 'PER_PLAYER' as const }
    const layer = deriveSceneExplorationPatch(fogged, {
      illuminationLevels: levels,
      ownerUserId: PLAYER
    })
    const after = { ...fogged, fogLayers: layer ? [layer] : [] }
    return xs.filter((x) => isScenePointExplored(after, PLAYER, { x, y: 50 }))
  }

  it('clears nothing in darkness without a sense, and as far as darkvision reaches with one', () => {
    expect(explored(night(), 100, 130)).toEqual([])
    expect(explored(withHero({ senses: [darkvision(60)] }), 100, 160, 170)).toEqual([100, 160])
  })

  it('clears lit ground however far, and not the dark between', () => {
    expect(explored(night({ lights: [torch(300)] }), 100, 200, 265, 300, 335, 350)).toEqual([
      265, 300, 335
    ])
    expect(explored(night({ ambientIllumination: 'DIM' }), 1, 500, 999)).toEqual([1, 500, 999])
  })

  it('stops at walls and at magical darkness', () => {
    const day = { ambientIllumination: 'BRIGHT' as const }
    expect(explored(night({ ...day, barriers: [wall(200)] }), 150, 250)).toEqual([150])
    const zoned = night({ ...day, darknessZones: [magicalDarkness] })
    expect(explored(zoned, 110, 130, 150)).toEqual([110, 150])
    expect(explored(withHero({ senses: [truesight] }, zoned), 110, 130, 150)).toEqual([
      110, 130, 150
    ])
  })
})
