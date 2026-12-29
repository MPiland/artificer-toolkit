import {
  SceneBarrierIndex,
  scenePolygonBounds,
  visibilityPolygon,
  type SceneBounds
} from './geometry.js'
import { decodeBase64, encodeBase64 } from '../../utils/base64.js'
import {
  VTT_SCENE_LIMITS,
  type CampaignSceneState,
  type SceneFogChunk,
  type SceneFogLayer,
  type SceneFogMode,
  type ScenePoint,
  type ScenePolygon,
  type SceneToken,
  type SceneViewer
} from './scene.js'
import {
  createSceneIllumination,
  requireSceneIlluminationLevel,
  sceneTokenLights,
  type PerceptionSceneState,
  type SceneIlluminationLevel
} from './sceneCombatPerception.js'
import { createSceneEye, sceneSenseReaches, type SceneEye } from './sceneEye.js'
const FOG_CHUNK_SIDE = 32

/** One Scene's stored fog, without what is on the map. */
export type SceneFogState = Pick<CampaignSceneState, 'map' | 'fogMode' | 'fogLayers'>

/** What exploring reads: the fog, and everything that decides what a token sees of the map. */
export type SceneExplorationState = SceneFogState & PerceptionSceneState
function bitIsSet(bytes: Uint8Array, index: number): boolean {
  return (bytes[Math.floor(index / 8)]! & (1 << (index % 8))) !== 0
}

function setBit(bytes: Uint8Array, index: number): boolean {
  const byteIndex = Math.floor(index / 8)
  const mask = 1 << (index % 8)
  const current = bytes[byteIndex]!
  if ((current & mask) !== 0) return false
  bytes[byteIndex] = current | mask
  return true
}

function clearBit(bytes: Uint8Array, index: number): boolean {
  const byteIndex = Math.floor(index / 8)
  const mask = 1 << (index % 8)
  const current = bytes[byteIndex]!
  if ((current & mask) === 0) return false
  bytes[byteIndex] = current & ~mask
  return true
}

function scanlineIntersections(polygon: ScenePolygon, y: number): number[] {
  const intersections: number[] = []
  for (
    let index = 0, prior = polygon.points.length - 1;
    index < polygon.points.length;
    prior = index++
  ) {
    const a = polygon.points[index]!
    const b = polygon.points[prior]!
    if (a.y > y === b.y > y) continue
    intersections.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y))
  }
  return intersections.sort((left, right) => left - right)
}

function fogDimensions(state: Pick<SceneFogState, 'map'>): { height: number; width: number } {
  const scale = Math.min(
    1,
    VTT_SCENE_LIMITS.fogCellsPerSide / Math.max(state.map.width, state.map.height)
  )
  return {
    height: Math.max(1, Math.round(state.map.height * scale)),
    width: Math.max(1, Math.round(state.map.width * scale))
  }
}

function readLayerMask(layer: SceneFogLayer): Uint8Array {
  const mask = new Uint8Array(Math.ceil((layer.width * layer.height) / 8))
  for (const chunk of layer.chunks) {
    const bytes = decodeBase64(chunk.data)
    for (let localY = 0; localY < chunk.height; localY += 1) {
      for (let localX = 0; localX < chunk.width; localX += 1) {
        const localIndex = localY * chunk.width + localX
        if (!bitIsSet(bytes, localIndex)) continue
        setBit(mask, (chunk.y + localY) * layer.width + chunk.x + localX)
      }
    }
  }
  return mask
}

function chunkFromMask(
  mask: Uint8Array,
  layerWidth: number,
  chunkX: number,
  chunkY: number,
  chunksPerRow: number,
  layerHeight: number
): SceneFogChunk {
  const x = chunkX * FOG_CHUNK_SIDE
  const y = chunkY * FOG_CHUNK_SIDE
  const width = Math.min(FOG_CHUNK_SIDE, layerWidth - x)
  const height = Math.min(FOG_CHUNK_SIDE, layerHeight - y)
  const bytes = new Uint8Array(Math.ceil((width * height) / 8))
  for (let localY = 0; localY < height; localY += 1) {
    for (let localX = 0; localX < width; localX += 1) {
      if (!bitIsSet(mask, (y + localY) * layerWidth + x + localX)) continue
      setBit(bytes, localY * width + localX)
    }
  }
  return {
    data: encodeBase64(bytes),
    height,
    index: chunkY * chunksPerRow + chunkX,
    width,
    x,
    y
  }
}

/** Preserve the union of explored cells while replacing arbitrary chunk layouts with canonical tiles. */
export function canonicalizeSceneFogLayer(layer: SceneFogLayer): SceneFogLayer {
  const mask = readLayerMask(layer)
  const columns = Math.ceil(layer.width / FOG_CHUNK_SIDE)
  return {
    ...layer,
    chunks: Array.from({ length: columns * Math.ceil(layer.height / FOG_CHUNK_SIDE) }, (_, index) =>
      chunkFromMask(
        mask,
        layer.width,
        index % columns,
        Math.floor(index / columns),
        columns,
        layer.height
      )
    )
  }
}

/** Names why a fog layer cannot be written for this mode; OFF has no writable fog layer. */
export function sceneFogOwnerFailure(
  fogMode: SceneFogMode,
  ownerUserId: string | null
): string | null {
  if (fogMode === 'OFF') return 'Fog of war is off for this Scene.'
  if (fogMode === 'SHARED_PARTY' && ownerUserId !== null)
    return 'Shared-party fog requires the shared fog layer.'
  if (fogMode === 'PER_PLAYER' && ownerUserId === null)
    return 'Per-player fog requires a player-owned fog layer.'
  return null
}

function assertSceneFogOwner(fogMode: SceneFogMode, ownerUserId: string | null): void {
  const failure = sceneFogOwnerFailure(fogMode, ownerUserId)
  if (failure) throw new Error(failure)
}

function eligibleTokens(
  state: SceneExplorationState,
  ownerUserId: string | null,
  tokenIds: ReadonlySet<string> | null
): SceneToken[] {
  assertSceneFogOwner(state.fogMode, ownerUserId)
  return state.tokens.filter(
    (token) =>
      !token.hidden &&
      (tokenIds === null || tokenIds.has(token.id)) &&
      (ownerUserId === null
        ? token.controlledByUserIds.length > 0
        : token.controlledByUserIds.includes(ownerUserId))
  )
}

/** One view of the map: a line of sight, and what light and senses show the eye within it. */
interface SceneGroundView {
  eye: SceneEye
  lighting: SceneGroundLighting
  polygon: ScenePolygon
}

/** The level of any point for one state, and where a dark Scene can be brighter. */
interface SceneGroundLighting {
  /** Boxes of possible light; null when the whole map can be seen by. */
  lightBounds: readonly SceneBounds[] | null
  levelAt(point: ScenePoint): SceneIlluminationLevel
}

function sceneGroundLighting(
  state: SceneExplorationState,
  barrierIndex: SceneBarrierIndex,
  illuminationLevels: readonly SceneIlluminationLevel[]
): SceneGroundLighting {
  const lighting = createSceneIllumination(state, barrierIndex, illuminationLevels)
  const ambient = requireSceneIlluminationLevel(illuminationLevels, state.ambientIllumination)
  return {
    lightBounds: ambient.renderClass === 'DARK' ? lighting.lightBounds : null,
    levelAt: (point) =>
      requireSceneIlluminationLevel(illuminationLevels, lighting.at(point).illumination)
  }
}

function groundView(
  state: SceneExplorationState,
  token: SceneToken,
  lighting: SceneGroundLighting,
  barrierIndex: SceneBarrierIndex,
  illuminationLevels: readonly SceneIlluminationLevel[]
): SceneGroundView {
  return {
    eye: createSceneEye(state.grid, token, illuminationLevels),
    lighting,
    polygon: visibilityPolygon(
      token.position,
      // Sight has no distance limit in light, so it reaches the far corner of the map.
      Math.hypot(state.map.width, state.map.height),
      state.barriers,
      state.doorStates,
      barrierIndex
    )
  }
}

/** The boxes of the map a view can clear, so dark ground out of reach costs nothing. */
function clearableBounds({ eye, lighting }: SceneGroundView): readonly SceneBounds[] | null {
  if (eye.sightSuppressed) return eye.senseBounds
  return lighting.lightBounds && [...lighting.lightBounds, ...eye.senseBounds]
}

/**
 * Derive only newly explored canonical 32x32 fog chunks. Applying the returned layer is
 * monotonic: already explored cells stay explored and an unchanged view returns null.
 */
export function deriveSceneExplorationPatch(
  state: SceneExplorationState,
  options: {
    illuminationLevels: readonly SceneIlluminationLevel[]
    ownerUserId: string | null
    tokenIds?: readonly string[]
  }
): SceneFogLayer | null {
  const { illuminationLevels, ownerUserId } = options
  const barrierIndex = new SceneBarrierIndex(state.barriers)
  const lighting = sceneGroundLighting(state, barrierIndex, illuminationLevels)
  return exploredViewsPatch(
    state,
    ownerUserId,
    eligibleTokens(state, ownerUserId, options.tokenIds ? new Set(options.tokenIds) : null).map(
      (token) => groundView(state, token, lighting, barrierIndex, illuminationLevels)
    )
  )
}

/** Clear the ground each view shows from one owner's layer, returning only the changed chunks. */
function exploredViewsPatch(
  state: SceneExplorationState,
  ownerUserId: string | null,
  views: readonly SceneGroundView[]
): SceneFogLayer | null {
  if (views.length === 0) return null
  const existing = state.fogLayers.find((layer) => layer.ownerUserId === ownerUserId)
  const dimensions = existing ?? fogDimensions(state)
  const after = existing
    ? readLayerMask(existing)
    : new Uint8Array(Math.ceil((dimensions.width * dimensions.height) / 8))
  const changedChunkIndexes = new Set<number>()
  const chunksPerRow = Math.ceil(dimensions.width / FOG_CHUNK_SIDE)
  for (const view of views) {
    const bounds = scenePolygonBounds(view.polygon)
    const rows = new Map<number, number[]>()
    for (const box of clearableBounds(view) ?? [bounds]) {
      const minimumY = Math.max(
        0,
        Math.floor((Math.max(bounds.minY, box.minY) / state.map.height) * dimensions.height)
      )
      const maximumY = Math.min(
        dimensions.height - 1,
        Math.ceil((Math.min(bounds.maxY, box.maxY) / state.map.height) * dimensions.height)
      )
      for (let y = minimumY; y <= maximumY; y += 1) {
        const mapY = ((y + 0.5) / dimensions.height) * state.map.height
        const intersections = rows.get(y) ?? scanlineIntersections(view.polygon, mapY)
        rows.set(y, intersections)
        for (let index = 0; index + 1 < intersections.length; index += 2) {
          const from = Math.max(intersections[index]!, box.minX)
          const to = Math.min(intersections[index + 1]!, box.maxX)
          const minimumX = Math.max(0, Math.ceil((from / state.map.width) * dimensions.width - 0.5))
          const maximumX = Math.min(
            dimensions.width - 1,
            Math.floor((to / state.map.width) * dimensions.width - 0.5)
          )
          for (let x = minimumX; x <= maximumX; x += 1) {
            const cell = y * dimensions.width + x
            if (bitIsSet(after, cell)) continue
            const point = { x: ((x + 0.5) / dimensions.width) * state.map.width, y: mapY }
            if (!view.eye.discerns(point, view.lighting.levelAt(point))) continue
            setBit(after, cell)
            changedChunkIndexes.add(
              Math.floor(y / FOG_CHUNK_SIDE) * chunksPerRow + Math.floor(x / FOG_CHUNK_SIDE)
            )
          }
        }
      }
    }
  }
  if (changedChunkIndexes.size === 0) return null

  return {
    chunks: [...changedChunkIndexes]
      .sort((left, right) => left - right)
      .map((index) =>
        chunkFromMask(
          after,
          dimensions.width,
          index % chunksPerRow,
          Math.floor(index / chunksPerRow),
          chunksPerRow,
          dimensions.height
        )
      ),
    height: dimensions.height,
    ownerUserId,
    width: dimensions.width
  }
}
/** Bounds one move's visibility polygons: this many, plus at most one per path segment. */
const MAX_PATH_EXPLORATION_SAMPLES = 256

/**
 * Derive one cumulative exploration patch for a token's validated movement path, as when watching
 * the token walk it. Samples are close enough that, in open space, no sense's reach (or the map's
 * full span, for sight by light) misses more than one fog cell between them. Light the token sheds
 * moves with it, and shows the party's other tokens what it reaches at the end of the move.
 */
export function deriveSceneTokenPathExplorationPatch(
  state: SceneExplorationState,
  options: {
    illuminationLevels: readonly SceneIlluminationLevel[]
    ownerUserId: string | null
    path: readonly ScenePoint[]
    tokenId: string
  }
): SceneFogLayer | null {
  const { illuminationLevels, ownerUserId, path } = options
  if (path.length === 0) return null
  const mover = state.tokens.find((token) => token.id === options.tokenId)
  if (!mover) return null
  const explorers = eligibleTokens(state, ownerUserId, null)
  const barrierIndex = new SceneBarrierIndex(state.barriers)
  const lighting = sceneGroundLighting(state, barrierIndex, illuminationLevels)
  const others = mover.light
    ? explorers
        .filter((token) => token.id !== mover.id)
        .map((token) => groundView(state, token, lighting, barrierIndex, illuminationLevels))
    : []
  const positions = explorers.includes(mover)
    ? pathExplorationPositions(state, ownerUserId, mover, path, illuminationLevels)
    : []
  return exploredViewsPatch(state, ownerUserId, [
    ...positions.map((position) => {
      const moved = { ...mover, position }
      return groundView(
        state,
        moved,
        mover.light
          ? sceneGroundLighting(
              {
                ...state,
                tokens: state.tokens.map((token) => (token.id === mover.id ? moved : token))
              },
              barrierIndex,
              illuminationLevels
            )
          : lighting,
        barrierIndex,
        illuminationLevels
      )
    }),
    ...others
  ])
}

function pathExplorationPositions(
  state: SceneExplorationState,
  ownerUserId: string | null,
  token: SceneToken,
  path: readonly ScenePoint[],
  illuminationLevels: readonly SceneIlluminationLevel[]
): ScenePoint[] {
  const dimensions =
    state.fogLayers.find((layer) => layer.ownerUserId === ownerUserId) ?? fogDimensions(state)
  const fogCell = Math.max(state.map.width / dimensions.width, state.map.height / dimensions.height)
  const mapSpan = Math.hypot(state.map.width, state.map.height)
  const [light] = sceneTokenLights({ grid: state.grid, tokens: [token] })
  const radius = Math.min(
    mapSpan,
    ...sceneSenseReaches(state.grid, token, illuminationLevels)
      .filter(({ effect }) => effect !== 'TREMORSENSE')
      .map((reach) => reach.radius),
    ...(light ? [Math.max(light.brightRadius, light.dimRadius)].filter((reach) => reach > 0) : [])
  )
  // Samples `step` apart see everything within sqrt(r^2 - (step/2)^2) >= r - fogCell of the path.
  const coveringStep = 2 * Math.sqrt(radius ** 2 - Math.max(0, radius - fogCell) ** 2)
  const segmentLengths = path
    .slice(1)
    .map((point, index) => Math.hypot(point.x - path[index]!.x, point.y - path[index]!.y))
  const totalLength = segmentLengths.reduce((sum, length) => sum + length, 0)
  // A step of two footprints also looks through the openings the token walks past.
  const step = Math.max(
    Math.min(coveringStep, 2 * Math.max(token.height, token.width)),
    totalLength / MAX_PATH_EXPLORATION_SAMPLES
  )
  return [
    path[0]!,
    ...segmentLengths.flatMap((length, index) => {
      const from = path[index]!
      const to = path[index + 1]!
      const samples = Math.max(1, Math.ceil(length / step))
      return Array.from({ length: samples }, (_, sample) => {
        const progress = (sample + 1) / samples
        return { x: from.x + (to.x - from.x) * progress, y: from.y + (to.y - from.y) * progress }
      })
    })
  ]
}

/**
 * Derive only the fog layers a particular recipient may observe for a validated token preview.
 * Owners receive all affected per-player layers so their explicit player-preview mode stays exact.
 */
export function deriveSceneTokenPreviewFogLayers(
  state: SceneExplorationState,
  options: {
    illuminationLevels: readonly SceneIlluminationLevel[]
    path: readonly ScenePoint[]
    tokenId: string
    viewer: SceneViewer
  }
): SceneFogLayer[] {
  const token = state.tokens.find((candidate) => candidate.id === options.tokenId)
  if (!token || token.hidden) return []
  const owners =
    state.fogMode === 'OFF'
      ? []
      : state.fogMode === 'SHARED_PARTY'
        ? [null]
        : options.viewer.role === 'GM'
          ? [...new Set(token.controlledByUserIds)]
          : token.controlledByUserIds.includes(options.viewer.userId)
            ? [options.viewer.userId]
            : []
  return owners.flatMap((ownerUserId) => {
    const layer = deriveSceneTokenPathExplorationPatch(state, {
      illuminationLevels: options.illuminationLevels,
      ownerUserId,
      path: options.path,
      tokenId: token.id
    })
    return layer ? [layer] : []
  })
}

/** Build a complete manual fog replacement for one shared or per-player layer. */
export function createUniformSceneFogLayer(
  state: SceneFogState,
  options: { explored: boolean; ownerUserId: string | null }
): SceneFogLayer {
  assertSceneFogOwner(state.fogMode, options.ownerUserId)
  const existing = state.fogLayers.find((layer) => layer.ownerUserId === options.ownerUserId)
  const dimensions = existing ?? fogDimensions(state)
  const mask = new Uint8Array(Math.ceil((dimensions.width * dimensions.height) / 8))
  if (options.explored) mask.fill(0xff)
  const chunksPerRow = Math.ceil(dimensions.width / FOG_CHUNK_SIDE)
  const chunkRows = Math.ceil(dimensions.height / FOG_CHUNK_SIDE)
  return {
    chunks: Array.from({ length: chunksPerRow * chunkRows }, (_, index) =>
      chunkFromMask(
        mask,
        dimensions.width,
        index % chunksPerRow,
        Math.floor(index / chunksPerRow),
        chunksPerRow,
        dimensions.height
      )
    ),
    height: dimensions.height,
    ownerUserId: options.ownerUserId,
    width: dimensions.width
  }
}

/**
 * Apply a bounded map-space rectangle to one fog layer. The returned patch contains only
 * canonical chunks whose bits changed, so it composes with concurrent unrelated fog edits.
 */
export function createSceneFogAreaPatch(
  state: SceneFogState,
  options: {
    explored: boolean
    ownerUserId: string | null
    rectangle: { a: ScenePoint; b: ScenePoint }
  }
): SceneFogLayer | null {
  assertSceneFogOwner(state.fogMode, options.ownerUserId)
  const existing = state.fogLayers.find((layer) => layer.ownerUserId === options.ownerUserId)
  const dimensions = existing ?? fogDimensions(state)
  const before = existing
    ? readLayerMask(existing)
    : new Uint8Array(Math.ceil((dimensions.width * dimensions.height) / 8))
  const after = before.slice()
  const minimumMapX = Math.max(0, Math.min(options.rectangle.a.x, options.rectangle.b.x))
  const maximumMapX = Math.min(
    state.map.width,
    Math.max(options.rectangle.a.x, options.rectangle.b.x)
  )
  const minimumMapY = Math.max(0, Math.min(options.rectangle.a.y, options.rectangle.b.y))
  const maximumMapY = Math.min(
    state.map.height,
    Math.max(options.rectangle.a.y, options.rectangle.b.y)
  )
  if (minimumMapX >= maximumMapX || minimumMapY >= maximumMapY) return null
  const minimumX = Math.max(0, Math.floor((minimumMapX / state.map.width) * dimensions.width))
  const maximumX = Math.min(
    dimensions.width - 1,
    Math.ceil((maximumMapX / state.map.width) * dimensions.width) - 1
  )
  const minimumY = Math.max(0, Math.floor((minimumMapY / state.map.height) * dimensions.height))
  const maximumY = Math.min(
    dimensions.height - 1,
    Math.ceil((maximumMapY / state.map.height) * dimensions.height) - 1
  )
  const changed = new Set<number>()
  const chunksPerRow = Math.ceil(dimensions.width / FOG_CHUNK_SIDE)
  for (let y = minimumY; y <= maximumY; y += 1) {
    for (let x = minimumX; x <= maximumX; x += 1) {
      const changedBit = options.explored
        ? setBit(after, y * dimensions.width + x)
        : clearBit(after, y * dimensions.width + x)
      if (changedBit) {
        changed.add(Math.floor(y / FOG_CHUNK_SIDE) * chunksPerRow + Math.floor(x / FOG_CHUNK_SIDE))
      }
    }
  }
  if (changed.size === 0) return null
  return {
    chunks: [...changed]
      .sort((left, right) => left - right)
      .map((index) =>
        chunkFromMask(
          after,
          dimensions.width,
          index % chunksPerRow,
          Math.floor(index / chunksPerRow),
          chunksPerRow,
          dimensions.height
        )
      ),
    height: dimensions.height,
    ownerUserId: options.ownerUserId,
    width: dimensions.width
  }
}

export function isSceneFogCellExplored(layer: SceneFogLayer, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= layer.width || y >= layer.height) return false
  const chunk = layer.chunks.find(
    (candidate) =>
      x >= candidate.x &&
      y >= candidate.y &&
      x < candidate.x + candidate.width &&
      y < candidate.y + candidate.height
  )
  if (!chunk) return false
  const bitIndex = (y - chunk.y) * chunk.width + x - chunk.x
  const byteIndex = Math.floor(bitIndex / 8)
  const blockStart = Math.floor(byteIndex / 3) * 4
  // A cell needs only its three-byte Base64 block, even in a full-map chunk.
  return bitIsSet(
    decodeBase64(chunk.data.slice(blockStart, blockStart + 4)),
    (byteIndex % 3) * 8 + (bitIndex % 8)
  )
}

/** With fog OFF every point, segment and polygon counts as explored for every player. */
export function isScenePointExplored(
  state: SceneFogState,
  ownerUserId: string,
  point: ScenePoint
): boolean {
  if (state.fogMode === 'OFF') return true
  if (point.x < 0 || point.y < 0 || point.x > state.map.width || point.y > state.map.height) {
    return false
  }
  return state.fogLayers
    .filter((layer) => layer.ownerUserId === null || layer.ownerUserId === ownerUserId)
    .some((layer) => {
      const x = Math.min(layer.width - 1, Math.floor((point.x / state.map.width) * layer.width))
      const y = Math.min(layer.height - 1, Math.floor((point.y / state.map.height) * layer.height))
      return isSceneFogCellExplored(layer, x, y)
    })
}

export function isSceneSegmentExplored(
  state: SceneFogState,
  ownerUserId: string,
  a: ScenePoint,
  b: ScenePoint
): boolean {
  if (state.fogMode === 'OFF') return true
  const layers = state.fogLayers.filter(
    (layer) => layer.ownerUserId === null || layer.ownerUserId === ownerUserId
  )
  if (layers.length === 0) return false
  const halfCellX = state.map.width / (Math.max(...layers.map((layer) => layer.width)) * 2)
  const halfCellY = state.map.height / (Math.max(...layers.map((layer) => layer.height)) * 2)
  const steps = Math.max(
    1,
    Math.ceil(
      Math.max(Math.abs(b.x - a.x) / state.map.width, Math.abs(b.y - a.y) / state.map.height) *
        VTT_SCENE_LIMITS.fogCellsPerSide
    )
  )
  let start = 0
  let end = 1
  for (const [origin, delta, lower, upper] of [
    [a.x, b.x - a.x, -halfCellX, state.map.width + halfCellX],
    [a.y, b.y - a.y, -halfCellY, state.map.height + halfCellY]
  ] as const) {
    if (delta === 0) {
      if (origin < lower || origin > upper) return false
      continue
    }
    const first = (lower - origin) / delta
    const last = (upper - origin) / delta
    start = Math.max(start, Math.min(first, last))
    end = Math.min(end, Math.max(first, last))
    if (start > end) return false
  }
  // Keep the original sample lattice; off-map samples cannot explore any of the five probes.
  const firstIndex = Math.max(0, Math.floor(start * steps) - 1)
  const lastIndex = Math.min(steps, Math.ceil(end * steps) + 1)
  for (let index = firstIndex; index <= lastIndex; index += 1) {
    const progress = index / steps
    const point = {
      x: a.x + (b.x - a.x) * progress,
      y: a.y + (b.y - a.y) * progress
    }
    if (
      [
        point,
        { x: point.x - halfCellX, y: point.y },
        { x: point.x + halfCellX, y: point.y },
        { x: point.x, y: point.y - halfCellY },
        { x: point.x, y: point.y + halfCellY }
      ].some((candidate) => isScenePointExplored(state, ownerUserId, candidate))
    ) {
      return true
    }
  }
  return false
}

export function isScenePolygonExplored(
  state: SceneFogState,
  ownerUserId: string,
  polygon: ScenePolygon
): boolean {
  if (polygon.points.length === 0) return false
  const centroid = polygon.points.reduce(
    (point, candidate) => ({ x: point.x + candidate.x, y: point.y + candidate.y }),
    { x: 0, y: 0 }
  )
  if (
    isScenePointExplored(state, ownerUserId, {
      x: centroid.x / polygon.points.length,
      y: centroid.y / polygon.points.length
    })
  ) {
    return true
  }
  return polygon.points.some((point, index) =>
    isSceneSegmentExplored(
      state,
      ownerUserId,
      point,
      polygon.points[(index + 1) % polygon.points.length]!
    )
  )
}
