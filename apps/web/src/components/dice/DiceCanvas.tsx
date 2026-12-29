import { Canvas, useFrame, useLoader, useThree } from '@react-three/fiber'
import { Physics, useRapier, type RapierContext } from '@react-three/rapier'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  Group,
  Quaternion,
  TextureLoader,
  type BufferGeometry,
  type Mesh,
  type MeshStandardMaterial
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { RollResultDto } from '@artificer-toolkit/schema/api/rolls'
import type { DicePresentationPreferences } from '#app/settings/dicePreferences'
import { getVisualDiceStages, isDieNearlyStill, type VisualDie } from './dice3d.utils'
import { DICE_GRAIN_URL, dieModelUrl } from './diceModelPreload'
import {
  DIE_PARTS,
  getRestingRotation,
  readDieModel,
  type DieModel,
  type DiePart
} from './dieModel'
import {
  createForgedMaterials,
  createForgeEnvironment,
  FLARE_SECONDS,
  numberGlow
} from './forgedDice'
import * as diceStyles from './dice.css'

type VectorTuple = [number, number, number]
type RotationTuple = [number, number, number, number]
type DieMaterials = Record<DiePart, MeshStandardMaterial>
type DieFrame = { position: VectorTuple; rotation: RotationTuple }
type DiePlayback = {
  correction: Quaternion
  die: VisualDie
  frames: DieFrame[]
  model: DieModel
}

function getLaunch(dieId: string, index: number, width: number, height: number) {
  let seed = 2_166_136_261
  for (let cursor = 0; cursor < dieId.length; cursor += 1) {
    seed = Math.imul(seed ^ dieId.charCodeAt(cursor), 16_777_619)
  }
  const sample = (shift: number) => ((seed >>> shift) & 255) / 255
  const column = index % 4
  const row = Math.floor(index / 4)

  return {
    angularVelocity: [4.5 + sample(0) * 3, 6 + sample(8) * 3, 5 + sample(16) * 3] as VectorTuple,
    position: [
      -Math.max(width / 2 - 2, 4) + column * 2.4,
      Math.max(height / 2 - 2, 4) - row * 2.4,
      3 + sample(24) * 0.8
    ] as VectorTuple,
    velocity: [8.5 + sample(16) * 3, -2.5 - sample(8) * 2, 3.5 + sample(0) * 1.5] as VectorTuple
  }
}

function buildPlayback(
  rapier: RapierContext['rapier'],
  dice: VisualDie[],
  models: Map<VisualDie['die'], DieModel>,
  width: number,
  height: number
) {
  const halfWidth = width / 2
  const halfHeight = height / 2
  const world = new rapier.World({ x: 0, y: 0, z: -18 })
  world.timestep = 1 / 60

  try {
    const table = world.createRigidBody(rapier.RigidBodyDesc.fixed())
    const addTableCollider = (size: VectorTuple, position: VectorTuple) => {
      const collider = rapier.ColliderDesc.cuboid(...size)
        .setTranslation(...position)
        .setRestitution(0.2)
      world.createCollider(collider, table)
    }
    addTableCollider([halfWidth, halfHeight, 0.25], [0, 0, -1.35])
    addTableCollider([0.25, halfHeight, 4], [-halfWidth, 0, 2])
    addTableCollider([0.25, halfHeight, 4], [halfWidth, 0, 2])
    addTableCollider([halfWidth, 0.25, 4], [0, -halfHeight, 2])
    addTableCollider([halfWidth, 0.25, 4], [0, halfHeight, 2])

    const prepared = dice.map((die, index) => {
      const model = models.get(die.die)
      if (!model) throw new Error(`The d${die.die} model is unavailable.`)
      const launch = getLaunch(die.id, index, width, height)
      const body = world.createRigidBody(
        rapier.RigidBodyDesc.dynamic()
          .setTranslation(...launch.position)
          .setLinvel(...launch.velocity)
          .setAngvel({
            x: launch.angularVelocity[0],
            y: launch.angularVelocity[1],
            z: launch.angularVelocity[2]
          })
          .setLinearDamping(0.22)
          .setAngularDamping(0.28)
          .setCanSleep(false)
      )
      const collider = rapier.ColliderDesc.convexHull(model.colliderVertices)
      if (!collider) throw new Error(`The d${die.die} model cannot form a convex collider.`)
      collider.setFriction(0.72).setRestitution(0.42)
      world.createCollider(collider, body)
      return { body, die, frames: [] as DieFrame[], model }
    })
    const stableFrames = prepared.map(() => 0)

    for (let step = 0; step < 420; step += 1) {
      if (step === 240) {
        prepared.forEach(({ body }) => {
          body.setLinearDamping(2.5)
          body.setAngularDamping(2.5)
        })
      }
      world.step()
      prepared.forEach(({ body, frames }, index) => {
        const position = body.translation()
        const rotation = body.rotation()
        frames.push({
          position: [position.x, position.y, position.z],
          rotation: [rotation.x, rotation.y, rotation.z, rotation.w]
        })
        stableFrames[index] = isDieNearlyStill(body.linvel(), body.angvel())
          ? stableFrames[index] + 1
          : 0
      })
      if (step >= 60 && stableFrames.every((count) => count >= 12)) break
    }

    return prepared.map(({ die, frames, model }) => {
      const finalRotation = frames.at(-1)?.rotation
      if (!finalRotation) throw new Error(`The d${die.die} simulation did not produce a frame.`)
      const correction = new Quaternion(...finalRotation)
        .invert()
        .multiply(getRestingRotation(model, die.die, die.faceValue))
      return { correction, die, frames, model } satisfies DiePlayback
    })
  } finally {
    world.free()
  }
}

function PlaybackDie({
  materials,
  playback,
  onSettled
}: {
  materials: DieMaterials
  playback: DiePlayback
  onSettled: (id: string) => void
}) {
  const groupRef = useRef<Group>(null)
  const numberRef = useRef<Mesh<BufferGeometry, MeshStandardMaterial>>(null)
  const startedAtRef = useRef<number | null>(null)
  const settledRef = useRef(false)
  const cooledRef = useRef(false)
  // A die keeps the motion it was thrown with. A later stage simulates the table again, and that
  // run's frames and face correction would turn a die that has already come to rest.
  const [{ correction, frames, model }] = useState(playback)
  const initialRotation = useMemo(() => new Quaternion(...frames[0].rotation), [frames])
  // Each die fades and flares on its own, so it has its own copy of the style's materials.
  const dieMaterials = useMemo(() => {
    const copy = (part: DiePart) => {
      const material = materials[part].clone()
      material.opacity = playback.die.kept ? 1 : 0.38
      material.transparent = !playback.die.kept
      return material
    }
    return {
      body: copy('body'),
      edge: copy('edge'),
      number: copy('number'),
      accent: copy('accent')
    }
  }, [materials, playback.die.kept])

  useEffect(() => () => DIE_PARTS.forEach((part) => dieMaterials[part].dispose()), [dieMaterials])

  useFrame(({ clock, invalidate }) => {
    const group = groupRef.current
    const number = numberRef.current
    if (!group || !number || cooledRef.current) return
    startedAtRef.current ??= clock.elapsedTime
    const elapsed = clock.elapsedTime - startedAtRef.current
    const frameIndex = Math.min(Math.floor(elapsed * 60), frames.length - 1)
    const frame = frames[frameIndex]
    group.position.set(...frame.position)
    group.quaternion.set(...frame.rotation)

    const sinceLanding = elapsed - (frames.length - 1) / 60
    number.material.emissiveIntensity = numberGlow(sinceLanding)
    if (sinceLanding < FLARE_SECONDS) invalidate()
    else cooledRef.current = true

    if (frameIndex === frames.length - 1 && !settledRef.current) {
      settledRef.current = true
      onSettled(playback.die.id)
    }
  })

  return (
    <group position={frames[0].position} quaternion={initialRotation} ref={groupRef}>
      <group quaternion={correction}>
        {DIE_PARTS.map((part) => (
          <mesh
            castShadow
            geometry={model.geometries[part]}
            key={part}
            material={dieMaterials[part]}
            name={part}
            receiveShadow
            ref={part === 'number' ? numberRef : undefined}
            scale={model.scale}
          />
        ))}
      </group>
    </group>
  )
}

function DicePlayback({
  dice,
  materials,
  models,
  onDieSettled
}: {
  dice: VisualDie[]
  materials: DieMaterials
  models: Map<VisualDie['die'], DieModel>
  onDieSettled: (id: string) => void
}) {
  const { rapier } = useRapier()
  const viewport = useThree((state) => state.viewport)
  const playback = useMemo(
    () => buildPlayback(rapier, dice, models, viewport.width, viewport.height),
    [dice, models, rapier, viewport.height, viewport.width]
  )

  return playback.map((die) => (
    <PlaybackDie key={die.die.id} materials={materials} onSettled={onDieSettled} playback={die} />
  ))
}

function DiceTable({
  dice,
  onDieSettled,
  onReady,
  rollId,
  shadowMapSize
}: {
  dice: VisualDie[]
  onDieSettled: (id: string) => void
  onReady: (rollId: string) => void
  rollId?: string
  shadowMapSize: number
}) {
  const diceTypes = useMemo(() => [...new Set(dice.map((die) => die.die))], [dice])
  const files = useLoader(GLTFLoader, diceTypes.map(dieModelUrl))
  const grain = useLoader(TextureLoader, DICE_GRAIN_URL)
  const materials = useMemo(() => createForgedMaterials(grain), [grain])
  const environment = useMemo(() => createForgeEnvironment(), [])
  const models = useMemo(
    () =>
      new Map(diceTypes.map((die, index) => [die, readDieModel(files[index].scene, die)] as const)),
    [diceTypes, files]
  )

  useEffect(() => {
    if (rollId) onReady(rollId)
  }, [onReady, rollId])

  return (
    <>
      <primitive attach='environment' object={environment} />
      <directionalLight
        castShadow
        intensity={2.4}
        position={[-10, -8, 18]}
        shadow-mapSize-height={shadowMapSize}
        shadow-mapSize-width={shadowMapSize}
      />
      <directionalLight intensity={0.6} position={[12, 7, 10]} />
      <Physics colliders={false} gravity={[0, 0, -18]} paused updateLoop='independent'>
        <DicePlayback
          dice={dice}
          materials={materials}
          models={models}
          onDieSettled={onDieSettled}
        />
      </Physics>
    </>
  )
}

export default function DiceCanvas({
  onReady,
  onRollSettled,
  preferences,
  roll,
  staticFallback
}: {
  onReady: (rollId: string) => void
  onRollSettled: (rollId: string) => void
  preferences: DicePresentationPreferences
  roll?: RollResultDto
  staticFallback: ReactNode
}) {
  const visualStages = useMemo(() => (roll ? getVisualDiceStages(roll) : [[], []]), [roll])
  const playbackStages = visualStages.slice(0, -1)
  const settledDiceForRoll = visualStages.at(-1) ?? []
  const [stageIndex, setStageIndex] = useState(0)
  const playbackDice = playbackStages[Math.min(stageIndex, playbackStages.length - 1)] ?? []
  const settledDice = useRef(new Set<string>())
  const activeRollId = useRef(roll?.id)
  const [settledRollId, setSettledRollId] = useState<string>()
  const dice = settledRollId === roll?.id ? settledDiceForRoll : playbackDice
  const shadowMapSize =
    preferences.shadowQuality === 'HIGH'
      ? 2048
      : preferences.shadowQuality === 'MEDIUM'
        ? 1024
        : 512

  const [seenRollId, setSeenRollId] = useState(roll?.id)
  if (seenRollId !== roll?.id) {
    setSeenRollId(roll?.id)
    setStageIndex(0)
    setSettledRollId(undefined)
  }

  useEffect(() => {
    activeRollId.current = roll?.id
    settledDice.current.clear()
  }, [roll?.id])

  const handleDieSettled = useCallback(
    (id: string) => {
      if (!roll || activeRollId.current !== roll.id) return
      settledDice.current.add(id)
      if (settledDice.current.size === dice.length) {
        const nextStage = playbackStages[stageIndex + 1]
        if (nextStage) {
          const currentIds = new Set(playbackDice.map((die) => die.id))
          settledDice.current = new Set(
            nextStage.filter((die) => currentIds.has(die.id)).map((die) => die.id)
          )
          setStageIndex((current) => current + 1)
          return
        }
        setSettledRollId(roll.id)
        onRollSettled(roll.id)
      }
    },
    [onRollSettled, playbackDice, playbackStages, roll, stageIndex]
  )

  return (
    <div className={diceStyles.diceCanvas}>
      <Canvas
        camera={{ far: 100, near: 0.1, position: [0, 0, 30], zoom: 32 }}
        dpr={preferences.postProcessing ? [1, 1.75] : 1}
        fallback={null}
        flat={!preferences.postProcessing}
        frameloop='demand'
        gl={{
          alpha: true,
          antialias: preferences.postProcessing,
          powerPreference: 'high-performance'
        }}
        orthographic
        shadows='percentage'
        style={{ pointerEvents: 'none' }}
      >
        <DiceTable
          dice={dice}
          onDieSettled={handleDieSettled}
          onReady={onReady}
          rollId={roll?.id}
          shadowMapSize={shadowMapSize}
        />
      </Canvas>
      {roll && settledRollId === roll.id ? staticFallback : null}
    </div>
  )
}
