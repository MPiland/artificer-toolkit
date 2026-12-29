import {
  canonicalizeSceneFogLayer,
  deriveSceneExplorationPatch,
  deriveSceneTokenPathExplorationPatch,
  type SceneExplorationState
} from './exploration.js'
import type {
  SceneAtomicDelta,
  SceneFogLayer,
  SceneFogMode,
  ScenePoint,
  SceneToken
} from './scene.js'
import type { SceneIlluminationLevel } from './sceneCombatPerception.js'

/**
 * Whether changes on this Scene derive fog exploration: fog is on and a fog layer or a player's
 * token exists. Fog OFF derives none, so kept layers do not apply.
 */
export function sceneDerivesExploration(scene: {
  fogMode: SceneFogMode
  fogLayerCount: number
  tokens: readonly Pick<SceneToken, 'controlledByUserIds' | 'hidden'>[]
}): boolean {
  return (
    scene.fogMode !== 'OFF' &&
    (scene.fogLayerCount > 0 ||
      scene.tokens.some((token) => !token.hidden && token.controlledByUserIds.length > 0))
  )
}

/** The tokens that can see more after this change, or null when it changes nothing anyone sees. */
function tokenIdsSeeingMore(
  tokens: readonly SceneToken[],
  delta: SceneAtomicDelta
): string[] | null {
  const movedId =
    delta.kind === 'TOKEN_MOVED'
      ? delta.tokenId
      : delta.kind === 'TOKEN_UPSERTED'
        ? delta.token.id
        : null
  // A token that sheds light shows every other token what it lights.
  if (movedId !== null && !tokens.find((token) => token.id === movedId)?.light) return [movedId]
  switch (delta.kind) {
    case 'TOKEN_MOVED':
    case 'TOKEN_UPSERTED':
    case 'DOOR_STATE_SET':
    case 'BARRIER_UPSERTED':
    case 'BARRIER_REMOVED':
    case 'AMBIENT_ILLUMINATION_SET':
    case 'LIGHT_UPSERTED':
    case 'DARKNESS_UPSERTED':
    case 'DARKNESS_REMOVED':
    case 'FOG_MODE_SET':
      return tokens.map((token) => token.id)
    default:
      return null
  }
}

/** Selects whose fog a change can clear, so only their layers are loaded. */
export function planSceneCommandExploration(
  state: Omit<SceneExplorationState, 'fogLayers'>,
  delta: SceneAtomicDelta,
  illuminationLevels: readonly SceneIlluminationLevel[]
): {
  illuminationLevels: readonly SceneIlluminationLevel[]
  state: Omit<SceneExplorationState, 'fogLayers'>
  tokenIds: string[]
  owners: (string | null)[]
} {
  // Fog OFF records no exploration; layers kept from an earlier fog mode stay unchanged.
  const candidates = state.fogMode === 'OFF' ? null : tokenIdsSeeingMore(state.tokens, delta)
  const explorers = state.tokens.filter(
    (token) =>
      candidates?.includes(token.id) && !token.hidden && token.controlledByUserIds.length > 0
  )
  const owners =
    explorers.length === 0
      ? []
      : state.fogMode === 'SHARED_PARTY'
        ? [null]
        : [...new Set(explorers.flatMap((token) => token.controlledByUserIds))]
  return { illuminationLevels, state, tokenIds: explorers.map((token) => token.id), owners }
}
type ExplorationPlan = ReturnType<typeof planSceneCommandExploration>

/** The newly explored chunks of one fog owner's layer; a token move explores along its path. */
function deriveOwnerExplorationPatch(
  plan: ExplorationPlan,
  input: {
    ownerUserId: string | null
    existing: SceneFogLayer | null
    movement?: { tokenId: string; path: readonly ScenePoint[] }
  }
): SceneFogLayer | null {
  const recipientState = { ...plan.state, fogLayers: input.existing ? [input.existing] : [] }
  return input.movement
    ? deriveSceneTokenPathExplorationPatch(recipientState, {
        illuminationLevels: plan.illuminationLevels,
        ownerUserId: input.ownerUserId,
        path: input.movement.path,
        tokenId: input.movement.tokenId
      })
    : deriveSceneExplorationPatch(recipientState, {
        illuminationLevels: plan.illuminationLevels,
        ownerUserId: input.ownerUserId,
        tokenIds: plan.tokenIds
      })
}

/**
 * The complete canonical layer a staged Scene command replaces for one fog owner, or null when it
 * explores nothing new. Staging replaces whole layers, so the existing chunks are carried forward.
 */
export function deriveSceneCommandFogLayer(
  plan: ExplorationPlan,
  input: Parameters<typeof deriveOwnerExplorationPatch>[1]
): SceneFogLayer | null {
  const patch = deriveOwnerExplorationPatch(plan, input)
  return patch
    ? canonicalizeSceneFogLayer({
        ...patch,
        chunks: [...(input.existing?.chunks ?? []), ...patch.chunks]
      })
    : null
}

/** The fog every affected owner gains from one change, as deltas of the same command. */
export function deriveSceneCommandExplorationDeltas(
  state: SceneExplorationState,
  delta: SceneAtomicDelta,
  illuminationLevels: readonly SceneIlluminationLevel[],
  movementPath?: readonly ScenePoint[]
): Extract<SceneAtomicDelta, { kind: 'FOG_CHUNKS_PATCHED' }>[] {
  const plan = planSceneCommandExploration(state, delta, illuminationLevels)
  return plan.owners.flatMap((ownerUserId) => {
    const layer = deriveOwnerExplorationPatch(plan, {
      ownerUserId,
      existing: state.fogLayers.find((candidate) => candidate.ownerUserId === ownerUserId) ?? null,
      ...(delta.kind === 'TOKEN_MOVED' && movementPath
        ? { movement: { tokenId: delta.tokenId, path: movementPath } }
        : {})
    })
    return layer ? [{ kind: 'FOG_CHUNKS_PATCHED' as const, layer }] : []
  })
}
