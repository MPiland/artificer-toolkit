import { createRoot, type Catalogue, type ReconcilerRoot, type RootStore } from '@react-three/fiber'
import { act, render } from '@testing-library/react'
import { Suspense, useLayoutEffect, type ReactNode } from 'react'
import { Mesh, Quaternion, type Group, type Object3D, type WebGLRenderer } from 'three'
import type { RollResultDto } from '@artificer-toolkit/schema/api/rolls'
import DiceCanvas from './DiceCanvas'
import type { createForgedMaterials } from './forgedDice'
import {
  DIE_PARTS,
  getRestingRotation,
  readDieModel,
  type DieModel,
  type DiePart
} from './dieModel'

const host = vi.hoisted(() => ({
  d20: undefined as Group | undefined,
  root: undefined as ReconcilerRoot<HTMLCanvasElement> | undefined,
  store: undefined as RootStore | undefined
}))

// WebGL and downloading are the platform; the d20 is the model the app ships. The DOM canvas becomes a real react-three-fiber root
// with a renderer that draws nothing, so the scene graph, frame loop and physics are all real.
vi.mock('@react-three/fiber', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@react-three/fiber')>()
  // The DOM canvas registers three.js as the elements a scene can use; its stand-in does the same.
  actual.extend((await import('three')) as unknown as Catalogue)
  const { Texture } = await import('three')
  const { loadShippedDie } = await import('./dieModel.fixtures')
  host.d20 = await loadShippedDie(20)
  const models = [{ scene: host.d20 }]
  const grain = new Texture()

  return {
    ...actual,
    Canvas: function Canvas({ children }: { children: ReactNode }) {
      useLayoutEffect(() => {
        host.store = host.root?.render(<Suspense fallback={null}>{children}</Suspense>)
      }, [children])
      return null
    },
    useLoader: (_loader: unknown, url: string | string[]) => (Array.isArray(url) ? models : grain)
  }
})

const preferences = { animate3d: true, postProcessing: true, shadowQuality: 'LOW' } as const

function createRoll(rollSequences: number[][], keptRollIndexes?: number[]): RollResultDto {
  const rolls = rollSequences.map((sequence) => sequence.at(-1)!)
  return {
    id: 'roll',
    evidence: {
      terms: [{ count: rolls.length, die: 20, rolls, rollSequences, keptRollIndexes }]
    }
  } as RollResultDto
}

type DieMesh = Mesh<
  DieModel['geometries'][DiePart],
  ReturnType<typeof createForgedMaterials>[DiePart]
>

/** Each die on the table, as the object that holds its four parts. */
function getDice() {
  const { scene } = host.store!.getState()
  scene.updateMatrixWorld(true)
  const dice: Object3D[] = []
  scene.traverse((object) => {
    if (object instanceof Mesh && object.name === 'body') dice.push(object.parent!)
  })
  return dice
}

function materialOf(die: Object3D, part: DiePart) {
  return (die.getObjectByName(part) as DieMesh).material
}

/** How far, in radians, a die is turned from the resting orientation that shows a face. */
function angleFromFace(die: Object3D, faceValue: number) {
  const resting = getRestingRotation(readDieModel(host.d20!, 20), 20, faceValue)
  return die.getWorldQuaternion(new Quaternion()).angleTo(resting)
}

async function step(seconds: number) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 5))
    host.store?.getState().advance(host.store.getState().clock.elapsedTime + seconds)
  })
}

async function playUntil(isDone: () => boolean) {
  for (let frame = 1; frame <= 200 && !isDone(); frame += 1) {
    await step(10)
  }
  expect(isDone()).toBe(true)
}

async function playRoll(roll: RollResultDto, onRollSettled: () => void) {
  render(
    <DiceCanvas
      onReady={vi.fn()}
      onRollSettled={onRollSettled}
      preferences={preferences}
      roll={roll}
      staticFallback={null}
    />
  )
}

describe('DiceCanvas resting dice', () => {
  beforeEach(async () => {
    const canvas = document.createElement('canvas')
    host.root = createRoot(canvas)
    await host.root.configure({
      frameloop: 'never',
      gl: {
        domElement: canvas,
        render: () => undefined,
        setPixelRatio: () => undefined,
        setSize: () => undefined,
        shadowMap: {}
      } as unknown as WebGLRenderer,
      orthographic: true,
      camera: { position: [0, 0, 30], zoom: 32 },
      size: { width: 960, height: 640, top: 0, left: 0 }
    })
  })

  afterEach(async () => {
    await act(async () => host.root?.unmount())
    host.store = undefined
  })

  it('keeps showing the rolled face after the roll settles', async () => {
    const onRollSettled = vi.fn()
    await playRoll(createRoll([[20]]), onRollSettled)

    await playUntil(() => onRollSettled.mock.calls.length > 0)

    expect(angleFromFace(getDice()[0], 20)).toBeCloseTo(0)
  })

  it('keeps a resting die on its face through a later re-roll stage, then fades it if dropped', async () => {
    const onRollSettled = vi.fn()
    await playRoll(createRoll([[12], [5, 14]], [1]), onRollSettled)

    await playUntil(() => host.store !== undefined && getDice().length === 2)
    const restingDie = getDice()[0]
    await playUntil(() => angleFromFace(restingDie, 12) < 1e-3)
    for (const part of DIE_PARTS) expect(materialOf(restingDie, part).opacity).toBe(1)

    await playUntil(() => onRollSettled.mock.calls.length > 0)

    expect(getDice()[0]).toBe(restingDie)
    expect(angleFromFace(restingDie, 12)).toBeCloseTo(0)
    for (const part of DIE_PARTS) expect(materialOf(restingDie, part).opacity).toBe(0.38)
  })

  it('flares the numbers when the die lands, then cools them', async () => {
    const onRollSettled = vi.fn()
    await playRoll(createRoll([[20]]), onRollSettled)
    await playUntil(() => host.store !== undefined && getDice().length === 1)
    const glow = () => materialOf(getDice()[0], 'number').emissiveIntensity

    for (let frame = 0; frame < 200 && onRollSettled.mock.calls.length === 0; frame += 1) {
      expect(glow()).toBe(1)
      await step(0.1)
    }
    await step(0.1)
    expect(glow()).toBeGreaterThan(1.5)

    await step(2)
    expect(glow()).toBe(1)
  })
})
