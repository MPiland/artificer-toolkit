import type {
  CampaignSceneState,
  SceneAtomicDelta,
  SceneActorVision,
  SceneDefinition,
  SceneDelta,
  SceneEvent,
  SceneEntity,
  SceneFogLayer,
  ScenePoint,
  SceneToken,
  SceneTokenLight,
  SceneTransientReveal,
  SceneViewer
} from './scene.js'
import { sceneFogOwnerKey, VTT_SCENE_LIMITS } from './scene.js'
import { lengthMeasurementInSceneUnits, senseRangeInSceneUnits } from './sceneMeasurement.js'
import {
  deriveSceneTokenPreviewFogLayers,
  isScenePointExplored,
  isScenePolygonExplored,
  isSceneSegmentExplored
} from './exploration.js'
import { controlsSceneToken, sceneTokenVisibility, type SceneSightContext } from './sceneSight.js'

function upsertById<T extends { id: string }>(values: T[], value: T): T[] {
  const index = values.findIndex((candidate) => candidate.id === value.id)
  if (index < 0) return [...values, value]
  return values.map((candidate, candidateIndex) => (candidateIndex === index ? value : candidate))
}

function removeById<T extends { id: string }>(values: T[], id: string): T[] {
  return values.filter((value) => value.id !== id)
}

/** The light an actor sheds, in the Scene's units, as its token carries it. */
function sceneTokenLight(
  light: NonNullable<SceneActorVision['light']>,
  grid: CampaignSceneState['grid']
): SceneTokenLight {
  return {
    brightRadius: lengthMeasurementInSceneUnits(light.bright, grid),
    dimRadius: lengthMeasurementInSceneUnits(light.dim, grid)
  }
}

/** Composes the light each bound actor sheds onto its token; other tokens are unchanged. */
export function withSceneTokenLights<T extends Pick<CampaignSceneState, 'tokens' | 'grid'>>(
  state: T,
  tokenLights: readonly { tokenId: string; light: NonNullable<SceneActorVision['light']> }[]
): T {
  if (!tokenLights.length) return state
  const lightByTokenId = new Map(tokenLights.map(({ tokenId, light }) => [tokenId, light]))
  return {
    ...state,
    tokens: state.tokens.map((token) => {
      const light = lightByTokenId.get(token.id)
      return light ? { ...token, light: sceneTokenLight(light, state.grid) } : token
    })
  }
}

/**
 * Presents the bound actor's senses (a Character's or a Creature's), whether its ordinary sight is
 * blocked, and the light it sheds on its token. An unlimited sense stays unlimited; a ranged sense whose range is empty is dropped.
 */
export function resolveSceneActorVision<T extends Pick<CampaignSceneState, 'tokens' | 'grid'>>(
  state: T,
  bindings: readonly { actorId: string; tokenId: string }[],
  actorVisions: readonly SceneActorVision[]
): T {
  const actorIdByTokenId = new Map(bindings.map((binding) => [binding.tokenId, binding.actorId]))
  const visionByActorId = new Map(actorVisions.map((vision) => [vision.actorId, vision]))
  return {
    ...state,
    tokens: state.tokens.map((token) => {
      const actorId = actorIdByTokenId.get(token.id)
      const actorVision = actorId ? visionByActorId.get(actorId) : undefined
      if (!actorVision) return token
      const { light } = actorVision
      return {
        ...token,
        ...(actorVision.passesBlockingBarriers ? { passesBlockingBarriers: true as const } : {}),
        senses: actorVision.senses.flatMap(({ range, ...sense }) => {
          const sceneRange = senseRangeInSceneUnits(range, state.grid)
          return sceneRange.rangeKind === 'DISTANCE' && sceneRange.amount <= 0
            ? []
            : [{ ...sense, range: sceneRange }]
        }),
        ...(actorVision.sightSuppressed ? { sightSuppressed: true as const } : {}),
        ...(light && { light: sceneTokenLight(light, state.grid) })
      }
    })
  }
}

function sceneAtomicDeltaConflictKey(delta: SceneAtomicDelta): string {
  switch (delta.kind) {
    case 'AMBIENT_ILLUMINATION_SET':
      return 'ENVIRONMENT:AMBIENT_ILLUMINATION'
    case 'TOKEN_UPSERTED':
      return `TOKEN:${delta.token.id}`
    case 'TOKEN_REMOVED':
    case 'TOKEN_MOVED':
    case 'TOKEN_MOVE_UNDONE':
    case 'TOKEN_FACING_SET':
      return `TOKEN:${delta.tokenId}`
    case 'DOOR_STATE_SET':
    case 'BARRIER_REMOVED':
      return `BARRIER:${delta.barrierId}`
    case 'BARRIER_UPSERTED':
      return `BARRIER:${delta.barrier.id}`
    case 'LIGHT_UPSERTED':
      return `LIGHT:${delta.light.id}`
    case 'LIGHT_REMOVED':
      return `LIGHT:${delta.lightId}`
    case 'DARKNESS_UPSERTED':
      return `DARKNESS:${delta.zone.id}`
    case 'DARKNESS_REMOVED':
      return `DARKNESS:${delta.zoneId}`
    case 'ANNOTATION_UPSERTED':
      return `ANNOTATION:${delta.annotation.id}`
    case 'ANNOTATION_REMOVED':
      return `ANNOTATION:${delta.annotationId}`
    case 'FOG_CHUNKS_PATCHED':
      return `FOG:${sceneFogOwnerKey(delta.layer.ownerUserId)}`
    case 'FOG_LAYER_REPLACED':
      return `FOG:${sceneFogOwnerKey(delta.ownerUserId)}`
    case 'VISION_REVEAL_MODE_SET':
      return 'VISION_REVEAL_MODE'
    case 'FOG_MODE_SET':
      return 'FOG_MODE'
    case 'MEASUREMENT_UPSERTED':
      return `MEASUREMENT:${delta.measurement.id}`
    case 'MEASUREMENT_REMOVED':
      return `MEASUREMENT:${delta.measurementId}`
  }
}

/**
 * Returns every resource a delta changes. Batches must retain derived deltas
 * (notably exploration fog) so stale commands can be safely rebased.
 */
export function sceneDeltaConflictKeys(delta: SceneDelta): string[] {
  if (delta.kind === 'BATCH') {
    return [...new Set(delta.deltas.flatMap((childDelta) => sceneDeltaConflictKeys(childDelta)))]
  }
  return [sceneAtomicDeltaConflictKey(delta)]
}

export function materializeCampaignScene(
  definition: SceneDefinition,
  sceneId: string
): CampaignSceneState {
  return {
    annotations: definition.annotations.map((annotation) => ({ ...annotation })),
    ambientIllumination: definition.ambientIllumination,
    barriers: definition.barriers.map((barrier) => ({ ...barrier })),
    campaignId: definition.campaignId,
    daylight: definition.daylight,
    darknessZones: definition.darknessZones.map((zone) => ({
      ...zone,
      polygon: { points: zone.polygon.points.map((point) => ({ ...point })) }
    })),
    definitionId: definition.id,
    definitionVersion: definition.version,
    doorStates: Object.fromEntries(
      definition.barriers
        .filter((barrier) => barrier.kind === 'DOOR')
        .map((barrier) => [barrier.id, barrier.initialState])
    ),
    fogLayers: [],
    fogMode: definition.fogMode,
    grid: structuredClone(definition.grid),
    id: sceneId,
    lights: definition.lights.map((light) => ({ ...light, position: { ...light.position } })),
    map: { ...definition.map },
    measurements: [],
    name: definition.name,
    tokens: definition.tokens.map((token) => ({
      ...token,
      controlledByUserIds: [...token.controlledByUserIds],
      position: { ...token.position },
      senses: token.senses.map((sense) => ({ ...sense }))
    })),
    version: 0,
    visionRevealMode: definition.visionRevealMode
  }
}

function applyAtomicDelta(state: CampaignSceneState, delta: SceneAtomicDelta): CampaignSceneState {
  switch (delta.kind) {
    case 'AMBIENT_ILLUMINATION_SET':
      return { ...state, ambientIllumination: delta.illumination, daylight: delta.daylight }
    case 'TOKEN_UPSERTED':
    case 'TOKEN_REMOVED':
    case 'TOKEN_MOVED':
    case 'TOKEN_MOVE_UNDONE':
    case 'TOKEN_FACING_SET':
    case 'DOOR_STATE_SET':
    case 'BARRIER_UPSERTED':
    case 'BARRIER_REMOVED':
      return applySceneGeometryDelta(state, delta)
    case 'LIGHT_UPSERTED':
      return { ...state, lights: upsertById(state.lights, delta.light) }
    case 'LIGHT_REMOVED':
      return { ...state, lights: removeById(state.lights, delta.lightId) }
    case 'DARKNESS_UPSERTED':
      return { ...state, darknessZones: upsertById(state.darknessZones, delta.zone) }
    case 'DARKNESS_REMOVED':
      return { ...state, darknessZones: removeById(state.darknessZones, delta.zoneId) }
    case 'ANNOTATION_UPSERTED':
      return { ...state, annotations: upsertById(state.annotations, delta.annotation) }
    case 'ANNOTATION_REMOVED':
      return { ...state, annotations: removeById(state.annotations, delta.annotationId) }
    case 'FOG_CHUNKS_PATCHED': {
      const key = sceneFogOwnerKey(delta.layer.ownerUserId)
      const index = state.fogLayers.findIndex(
        (layer) => sceneFogOwnerKey(layer.ownerUserId) === key
      )
      if (index < 0) return { ...state, fogLayers: [...state.fogLayers, delta.layer] }
      const current = state.fogLayers[index]
      if (
        !current ||
        current.width !== delta.layer.width ||
        current.height !== delta.layer.height
      ) {
        throw new Error('Fog layer dimensions cannot change through a chunk patch.')
      }
      const chunks = new Map(current.chunks.map((chunk) => [chunk.index, chunk]))
      for (const chunk of delta.layer.chunks) chunks.set(chunk.index, chunk)
      return {
        ...state,
        fogLayers: state.fogLayers.map((layer, layerIndex) =>
          layerIndex === index
            ? {
                ...layer,
                chunks: [...chunks.values()].sort((left, right) => left.index - right.index)
              }
            : layer
        )
      }
    }
    case 'FOG_LAYER_REPLACED': {
      if (delta.layer && delta.layer.ownerUserId !== delta.ownerUserId) {
        throw new Error('Fog replacement owner must match its layer owner.')
      }
      const key = sceneFogOwnerKey(delta.ownerUserId)
      const remaining = state.fogLayers.filter(
        (layer) => sceneFogOwnerKey(layer.ownerUserId) !== key
      )
      return {
        ...state,
        fogLayers: delta.layer ? [...remaining, structuredClone(delta.layer)] : remaining
      }
    }
    case 'VISION_REVEAL_MODE_SET':
      return { ...state, visionRevealMode: delta.mode }
    case 'FOG_MODE_SET':
      return { ...state, fogMode: delta.mode }
    case 'MEASUREMENT_UPSERTED':
      return { ...state, measurements: upsertById(state.measurements, delta.measurement) }
    case 'MEASUREMENT_REMOVED':
      return { ...state, measurements: removeById(state.measurements, delta.measurementId) }
  }
}

/** Apply geometry only; the caller still validates aggregate limits and commits derived fog. */
export function applySceneGeometryDelta<
  T extends Pick<CampaignSceneState, 'tokens' | 'barriers' | 'doorStates'>
>(
  state: T,
  delta: Extract<
    SceneAtomicDelta,
    {
      kind:
        | 'TOKEN_UPSERTED'
        | 'TOKEN_REMOVED'
        | 'TOKEN_MOVED'
        | 'TOKEN_MOVE_UNDONE'
        | 'TOKEN_FACING_SET'
        | 'DOOR_STATE_SET'
        | 'BARRIER_UPSERTED'
        | 'BARRIER_REMOVED'
    }
  >
): T {
  switch (delta.kind) {
    case 'TOKEN_UPSERTED':
      return { ...state, tokens: upsertById(state.tokens, delta.token) }
    case 'TOKEN_REMOVED':
      return { ...state, tokens: removeById(state.tokens, delta.tokenId) }
    case 'TOKEN_MOVED':
    case 'TOKEN_MOVE_UNDONE':
    case 'TOKEN_FACING_SET': {
      if (!state.tokens.some((token) => token.id === delta.tokenId)) {
        const change = {
          TOKEN_MOVED: 'move',
          TOKEN_MOVE_UNDONE: 'undo movement for',
          TOKEN_FACING_SET: 'turn'
        }[delta.kind]
        throw new Error(`Cannot ${change} a token that is not in the scene.`)
      }
      const patch = {
        ...(delta.kind !== 'TOKEN_FACING_SET' && { position: delta.position }),
        ...(delta.rotationDegrees !== undefined && { rotationDegrees: delta.rotationDegrees })
      }
      return {
        ...state,
        tokens: state.tokens.map((token) => {
          if (token.id !== delta.tokenId) return token
          if (delta.kind === 'TOKEN_FACING_SET') return { ...token, ...patch }
          // Cover is positional, so a move ends the GM's cover override.
          const { coverTierOverride: _cleared, ...moved } = token
          return { ...moved, ...patch }
        })
      }
    }
    case 'DOOR_STATE_SET': {
      if (
        !state.barriers.some((barrier) => barrier.id === delta.barrierId && barrier.kind === 'DOOR')
      ) {
        throw new Error('Cannot set state for a barrier that is not a door.')
      }
      return {
        ...state,
        doorStates: { ...state.doorStates, [delta.barrierId]: delta.state }
      }
    }
    case 'BARRIER_UPSERTED':
      return {
        ...state,
        barriers: upsertById(state.barriers, delta.barrier),
        doorStates:
          delta.barrier.kind === 'DOOR'
            ? state.doorStates[delta.barrier.id] === undefined
              ? { ...state.doorStates, [delta.barrier.id]: delta.barrier.initialState }
              : state.doorStates
            : Object.fromEntries(
                Object.entries(state.doorStates).filter(
                  ([barrierId]) => barrierId !== delta.barrier.id
                )
              )
      }
    case 'BARRIER_REMOVED': {
      return {
        ...state,
        barriers: removeById(state.barriers, delta.barrierId),
        doorStates: Object.fromEntries(
          Object.entries(state.doorStates).filter(([barrierId]) => barrierId !== delta.barrierId)
        )
      }
    }
  }
}

function assertSceneLimits(state: CampaignSceneState): void {
  const counts = [
    ['annotations', state.annotations.length, VTT_SCENE_LIMITS.annotations],
    ['barriers', state.barriers.length, VTT_SCENE_LIMITS.barriers],
    ['darkness zones', state.darknessZones.length, VTT_SCENE_LIMITS.darknessZones],
    ['lights', state.lights.length, VTT_SCENE_LIMITS.lights],
    ['measurements', state.measurements.length, VTT_SCENE_LIMITS.measurements],
    ['tokens', state.tokens.length, VTT_SCENE_LIMITS.tokens]
  ] as const
  for (const [label, count, limit] of counts) {
    if (count > limit) throw new Error(`Scene ${label} exceed the ${limit} item limit.`)
  }
  if (state.fogLayers.length > 101) throw new Error('Scene fog layers exceed the 101 layer limit.')
  if (state.fogLayers.some((layer) => layer.chunks.length > 256)) {
    throw new Error('Scene fog layers exceed the 256 chunk limit.')
  }
}

export function applySceneEvent(state: CampaignSceneState, event: SceneEvent): CampaignSceneState {
  if (event.sceneId !== state.id) throw new Error('Scene event targets a different scene.')
  return applySceneDelta(state, event.delta, event.version)
}

export function applySceneDelta(
  state: CampaignSceneState,
  delta: SceneDelta,
  version: number
): CampaignSceneState {
  if (version <= state.version) return state
  if (version !== state.version + 1) {
    throw new Error('Scene events must be applied in contiguous version order.')
  }
  const deltas = delta.kind === 'BATCH' ? delta.deltas : [delta]
  const next = {
    ...deltas.reduce((current, atomicDelta) => applyAtomicDelta(current, atomicDelta), state),
    version
  }
  assertSceneLimits(next)
  return next
}

export function replaySceneEvents(
  definition: SceneDefinition,
  sceneId: string,
  events: readonly SceneEvent[]
): CampaignSceneState {
  return events.reduce(
    (state, event) => applySceneEvent(state, event),
    materializeCampaignScene(definition, sceneId)
  )
}

/**
 * The same privacy predicate serves complete snapshots and independently paged collections. Tokens
 * follow `sceneTokenVisibility`, which also reads light and senses.
 */
export function isSceneEntityVisibleToViewer(
  state: Pick<CampaignSceneState, 'map' | 'fogLayers' | 'fogMode'>,
  viewer: SceneViewer,
  value: Exclude<SceneEntity, { collection: 'tokens' }>
): boolean {
  if (viewer.role === 'GM') return true
  switch (value.collection) {
    case 'annotations':
      return (
        value.entity.visibility === 'TABLE' &&
        isScenePointExplored(state, viewer.userId, value.entity.position)
      )
    case 'barriers':
      return isSceneSegmentExplored(state, viewer.userId, value.entity.a, value.entity.b)
    case 'darknessZones':
      return isScenePolygonExplored(state, viewer.userId, value.entity.polygon)
    case 'lights':
      return isScenePointExplored(state, viewer.userId, value.entity.position)
    case 'measurements':
      return true
  }
}

/** The Scene as one viewer is sent it: nothing hidden, unexplored or, for creatures, unseen. */
export function projectSceneForViewer(
  state: CampaignSceneState,
  viewer: SceneViewer,
  sight: SceneSightContext
): CampaignSceneState {
  if (viewer.role === 'GM') return structuredClone(state)
  const barriers = state.barriers.filter((barrier) =>
    isSceneEntityVisibleToViewer(state, viewer, { collection: 'barriers', entity: barrier })
  )
  const barrierIds = new Set(barriers.map((barrier) => barrier.id))
  return {
    ...structuredClone(state),
    annotations: state.annotations.filter((annotation) =>
      isSceneEntityVisibleToViewer(state, viewer, { collection: 'annotations', entity: annotation })
    ),
    barriers,
    darknessZones: state.darknessZones.filter((zone) =>
      isSceneEntityVisibleToViewer(state, viewer, { collection: 'darknessZones', entity: zone })
    ),
    doorStates: Object.fromEntries(
      Object.entries(state.doorStates).filter(([barrierId]) => barrierIds.has(barrierId))
    ),
    fogLayers: state.fogLayers.filter(
      (layer) => layer.ownerUserId === null || layer.ownerUserId === viewer.userId
    ),
    lights: state.lights.filter((light) =>
      isSceneEntityVisibleToViewer(state, viewer, { collection: 'lights', entity: light })
    ),
    tokens: state.tokens
      .filter(sceneTokenVisibility(state, viewer, sight))
      .map((token) => tokenForPlayer(token, viewer, sight))
  }
}

/** What a player's token sees is theirs alone; other tokens show only what is seen of them. */
function tokenForPlayer(
  token: SceneToken,
  viewer: SceneViewer,
  sight: SceneSightContext
): SceneToken {
  if (controlsSceneToken(token, viewer.userId, sight.boundTokenControl)) return token
  const { sightSuppressed: _private, ...shown } = token
  return { ...shown, senses: [] }
}

/**
 * Build a recipient-specific transient reveal without exposing the complete scene. `state` holds the
 * dragged token at the end of `path`, which starts where the token stands.
 */
export function projectSceneTokenPreviewForViewer(
  state: CampaignSceneState,
  options: {
    path: readonly ScenePoint[]
    sight: SceneSightContext
    tokenId: string
    viewer: SceneViewer
  }
): { reveal: SceneTransientReveal; visionLayers: SceneFogLayer[] } {
  const { path, sight, tokenId, viewer } = options
  if (state.visionRevealMode === 'ON_DROP')
    return { reveal: { barriers: [], doorStates: {}, tokens: [] }, visionLayers: [] }
  const visionLayers = deriveSceneTokenPreviewFogLayers(
    { ...state, zoneLights: sight.zoneLights },
    { illuminationLevels: sight.illuminationLevels, path, tokenId, viewer }
  )
  if (viewer.role === 'GM')
    return { reveal: { barriers: [], doorStates: {}, tokens: [] }, visionLayers }
  const revealed = visionLayers.reduce<CampaignSceneState>(
    (current, layer) => applyAtomicDelta(current, { kind: 'FOG_CHUNKS_PATCHED', layer }),
    state
  )
  const barriers = visionLayers.length
    ? state.barriers.filter((entity) => {
        const barrier = { collection: 'barriers' as const, entity }
        return (
          isSceneEntityVisibleToViewer(revealed, viewer, barrier) &&
          !isSceneEntityVisibleToViewer(state, viewer, barrier)
        )
      })
    : []
  const start = path[0]
  const sawBefore = sceneTokenVisibility(
    start
      ? {
          ...state,
          tokens: state.tokens.map((token) =>
            token.id === tokenId ? { ...token, position: start } : token
          )
        }
      : state,
    viewer,
    sight
  )
  const seesNow = sceneTokenVisibility(revealed, viewer, sight)
  return {
    reveal: {
      barriers,
      doorStates: Object.fromEntries(
        barriers.flatMap((barrier) => {
          const doorState = state.doorStates[barrier.id]
          return doorState ? [[barrier.id, doorState] as const] : []
        })
      ),
      tokens: state.tokens
        .filter((token) => token.id !== tokenId && seesNow(token) && !sawBefore(token))
        .map((token) => tokenForPlayer(token, viewer, sight))
    },
    visionLayers
  }
}

/** Lightweight token visibility check for private snapshots, deltas, and transient fanout. */
export function isSceneTokenVisibleToViewer(
  state: CampaignSceneState,
  viewer: SceneViewer,
  tokenId: string,
  sight: SceneSightContext
) {
  const token = state.tokens.find((candidate) => candidate.id === tokenId)
  return token !== undefined && sceneTokenVisibility(state, viewer, sight)(token)
}

function visibleAnnotation(state: CampaignSceneState, viewer: SceneViewer, annotationId: string) {
  const annotation = state.annotations.find((candidate) => candidate.id === annotationId)
  return viewer.role === 'GM' ||
    (annotation?.visibility === 'TABLE' &&
      isScenePointExplored(state, viewer.userId, annotation.position))
    ? annotation
    : undefined
}

/** One entity of a Scene state, when the viewer is sent it. */
function visibleEntity<K extends 'barriers' | 'darknessZones' | 'lights'>(
  state: CampaignSceneState,
  viewer: SceneViewer,
  collection: K,
  id: string
): CampaignSceneState[K][number] | undefined {
  const entity = state[collection].find((candidate) => candidate.id === id)
  return entity &&
    isSceneEntityVisibleToViewer(state, viewer, { collection, entity } as Extract<
      SceneEntity,
      { collection: K }
    >)
    ? entity
    : undefined
}

/** One state of the Scene and which of its tokens the viewer is sent there. */
interface ViewedSceneState {
  state: CampaignSceneState
  sees: (token: SceneToken) => boolean
}

function projectAtomicSceneDeltaForViewer(
  before: ViewedSceneState,
  after: ViewedSceneState,
  viewer: SceneViewer,
  rawDelta: SceneAtomicDelta,
  sight: SceneSightContext
): SceneAtomicDelta | null {
  const visibleToken = ({ state, sees }: ViewedSceneState, tokenId: string) =>
    state.tokens.find((token) => token.id === tokenId && sees(token))
  const upserted = (token: SceneToken): SceneAtomicDelta => ({
    kind: 'TOKEN_UPSERTED',
    token: structuredClone(tokenForPlayer(token, viewer, sight))
  })
  switch (rawDelta.kind) {
    case 'TOKEN_UPSERTED': {
      const next = visibleToken(after, rawDelta.token.id)
      if (next) return upserted(next)
      return visibleToken(before, rawDelta.token.id)
        ? { kind: 'TOKEN_REMOVED', tokenId: rawDelta.token.id }
        : null
    }
    case 'TOKEN_REMOVED':
    case 'TOKEN_MOVED':
    case 'TOKEN_MOVE_UNDONE':
    case 'TOKEN_FACING_SET': {
      const tokenId = rawDelta.tokenId
      const prior = visibleToken(before, tokenId)
      const next = visibleToken(after, tokenId)
      if (next && prior) {
        if (rawDelta.kind === 'TOKEN_REMOVED') return upserted(next)
        if (rawDelta.kind === 'TOKEN_FACING_SET') return structuredClone(rawDelta)
        const facing =
          rawDelta.rotationDegrees === undefined ? {} : { rotationDegrees: next.rotationDegrees }
        if (rawDelta.kind === 'TOKEN_MOVED') {
          return {
            kind: 'TOKEN_MOVED',
            tokenId,
            position: structuredClone(next.position),
            ...facing
          }
        }
        return {
          kind: 'TOKEN_MOVE_UNDONE',
          position: structuredClone(next.position),
          tokenId,
          undoneCommandId: rawDelta.undoneCommandId,
          ...facing
        }
      }
      if (next) return upserted(next)
      return prior ? { kind: 'TOKEN_REMOVED', tokenId } : null
    }
    case 'ANNOTATION_UPSERTED': {
      const prior = visibleAnnotation(before.state, viewer, rawDelta.annotation.id)
      const next = visibleAnnotation(after.state, viewer, rawDelta.annotation.id)
      if (next) return { kind: 'ANNOTATION_UPSERTED', annotation: structuredClone(next) }
      return prior ? { kind: 'ANNOTATION_REMOVED', annotationId: rawDelta.annotation.id } : null
    }
    case 'ANNOTATION_REMOVED': {
      const prior = visibleAnnotation(before.state, viewer, rawDelta.annotationId)
      const next = visibleAnnotation(after.state, viewer, rawDelta.annotationId)
      if (next) return { kind: 'ANNOTATION_UPSERTED', annotation: structuredClone(next) }
      return prior ? { kind: 'ANNOTATION_REMOVED', annotationId: rawDelta.annotationId } : null
    }
    case 'BARRIER_UPSERTED': {
      const next = visibleEntity(after.state, viewer, 'barriers', rawDelta.barrier.id)
      if (next) return { barrier: structuredClone(next), kind: 'BARRIER_UPSERTED' }
      return visibleEntity(before.state, viewer, 'barriers', rawDelta.barrier.id)
        ? { barrierId: rawDelta.barrier.id, kind: 'BARRIER_REMOVED' }
        : null
    }
    case 'BARRIER_REMOVED':
      return visibleEntity(before.state, viewer, 'barriers', rawDelta.barrierId)
        ? structuredClone(rawDelta)
        : null
    case 'DOOR_STATE_SET':
      return visibleEntity(after.state, viewer, 'barriers', rawDelta.barrierId)
        ? structuredClone(rawDelta)
        : null
    case 'LIGHT_UPSERTED': {
      const next = visibleEntity(after.state, viewer, 'lights', rawDelta.light.id)
      if (next) return { kind: 'LIGHT_UPSERTED', light: structuredClone(next) }
      return visibleEntity(before.state, viewer, 'lights', rawDelta.light.id)
        ? { kind: 'LIGHT_REMOVED', lightId: rawDelta.light.id }
        : null
    }
    case 'LIGHT_REMOVED':
      return visibleEntity(before.state, viewer, 'lights', rawDelta.lightId)
        ? structuredClone(rawDelta)
        : null
    case 'DARKNESS_UPSERTED': {
      const next = visibleEntity(after.state, viewer, 'darknessZones', rawDelta.zone.id)
      if (next) return { kind: 'DARKNESS_UPSERTED', zone: structuredClone(next) }
      return visibleEntity(before.state, viewer, 'darknessZones', rawDelta.zone.id)
        ? { kind: 'DARKNESS_REMOVED', zoneId: rawDelta.zone.id }
        : null
    }
    case 'DARKNESS_REMOVED':
      return visibleEntity(before.state, viewer, 'darknessZones', rawDelta.zoneId)
        ? structuredClone(rawDelta)
        : null
    case 'FOG_CHUNKS_PATCHED':
      return rawDelta.layer.ownerUserId === null || rawDelta.layer.ownerUserId === viewer.userId
        ? structuredClone(rawDelta)
        : null
    case 'FOG_LAYER_REPLACED':
      return rawDelta.ownerUserId === null || rawDelta.ownerUserId === viewer.userId
        ? structuredClone(rawDelta)
        : null
    default:
      return structuredClone(rawDelta)
  }
}

/** Changes that move no token, light, wall or fog, so nobody sees another creature or loses one. */
const SIGHT_NEUTRAL_DELTAS: ReadonlySet<SceneAtomicDelta['kind']> = new Set([
  'ANNOTATION_UPSERTED',
  'ANNOTATION_REMOVED',
  'MEASUREMENT_UPSERTED',
  'MEASUREMENT_REMOVED',
  'TOKEN_FACING_SET',
  'VISION_REVEAL_MODE_SET'
])

/**
 * One change as a viewer receives it. A move, light, door, wall or darkness change can bring other
 * creatures into a player's sight or take them out of it, so the player's delta also adds and
 * removes those tokens (D239).
 */
export function projectSceneDeltaForViewer(
  before: CampaignSceneState,
  after: CampaignSceneState,
  viewer: SceneViewer,
  rawDelta: SceneDelta,
  sight: SceneSightContext
): SceneDelta | null {
  if (viewer.role === 'GM') return structuredClone(rawDelta)
  const rawDeltas = rawDelta.kind === 'BATCH' ? rawDelta.deltas : [rawDelta]
  const viewed = (state: CampaignSceneState): ViewedSceneState => ({
    state,
    sees: sceneTokenVisibility(state, viewer, sight)
  })
  const prior = viewed(before)
  const next = viewed(after)
  const deltas = rawDeltas.flatMap(
    (delta) => projectAtomicSceneDeltaForViewer(prior, next, viewer, delta, sight) ?? []
  )
  if (rawDeltas.some((delta) => !SIGHT_NEUTRAL_DELTAS.has(delta.kind))) {
    const named = new Set(
      rawDeltas.flatMap((delta) =>
        delta.kind === 'TOKEN_UPSERTED' ? delta.token.id : 'tokenId' in delta ? delta.tokenId : []
      )
    )
    const seenBefore = new Set(
      before.tokens.filter((token) => !named.has(token.id) && prior.sees(token)).map(({ id }) => id)
    )
    for (const token of after.tokens) {
      if (named.has(token.id)) continue
      const sees = next.sees(token)
      if (sees === seenBefore.has(token.id)) continue
      deltas.push(
        sees
          ? {
              kind: 'TOKEN_UPSERTED',
              token: structuredClone(tokenForPlayer(token, viewer, sight))
            }
          : { kind: 'TOKEN_REMOVED', tokenId: token.id }
      )
    }
  }
  if (deltas.length === 0) return null
  return deltas.length === 1 ? deltas[0]! : { deltas, kind: 'BATCH' }
}
