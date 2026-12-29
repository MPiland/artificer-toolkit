import { createRoot, type Catalogue, type ReconcilerRoot, type RootStore } from '@react-three/fiber'
import { act, render } from '@testing-library/react'
import { Suspense, useLayoutEffect, type ReactNode } from 'react'
import {
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  type Scene,
  type WebGLRenderer
} from 'three'
import type { RollResultDto } from '@artificer-toolkit/schema/api/rolls'
import DiceCanvas from './DiceCanvas'
import { getTargetQuaternion } from './dice3d.utils'

const host = vi.hoisted(() => ({
  root: undefined as ReconcilerRoot<HTMLCanvasElement> | undefined,
  store: undefined as RootStore | undefined
}))

// WebGL and model loading are the platform. The DOM canvas becomes a real react-three-fiber root
// with a renderer that draws nothing, so the scene graph, frame loop and physics are all real.
vi.mock('@react-three/fiber', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@react-three/fiber')>()
  // The DOM canvas registers three.js as the elements a scene can use; its stand-in does the same.
  actual.extend((await import('three')) as unknown as Catalogue)
  const models = new Map<string, { scene: Group }>()
  const loaded = new Map<string, { scene: Group }[]>()

  function loadModel(url: string) {
    const mesh = new Mesh(new IcosahedronGeometry(1), new MeshStandardMaterial())
    mesh.name = url.slice(url.lastIndexOf('/') + 1, -'.glb'.length)
    const model = { scene: new Group().add(mesh) }
    models.set(url, model)
    return model
  }

  return {
    ...actual,
    Canvas: function Canvas({ children }: { children: ReactNode }) {
      useLayoutEffect(() => {
        host.store = host.root?.render(<Suspense fallback={null}>{children}</Suspense>)
      }, [children])
      return null
    },
    useLoader: (_loader: unknown, urls: string[]) => {
      const key = urls.join()
      const cached = loaded.get(key) ?? urls.map((url) => models.get(url) ?? loadModel(url))
      loaded.set(key, cached)
      return cached
    }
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

function getDice() {
  const scene: Scene = host.store!.getState().scene
  scene.updateMatrixWorld(true)
  const dice: Mesh<IcosahedronGeometry, MeshStandardMaterial>[] = []
  scene.traverse((object) => {
    if (object instanceof Mesh) dice.push(object)
  })
  return dice
}

/** How far, in radians, a die is turned from the resting orientation that shows a face. */
function angleFromFace(die: Mesh, faceValue: number) {
  return die.getWorldQuaternion(new Quaternion()).angleTo(getTargetQuaternion(20, faceValue))
}

async function playUntil(isDone: () => boolean) {
  for (let frame = 1; frame <= 200 && !isDone(); frame += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5))
      host.store?.getState().advance(host.store.getState().clock.elapsedTime + 10)
    })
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
    expect(restingDie.material.opacity).toBe(1)

    await playUntil(() => onRollSettled.mock.calls.length > 0)

    expect(getDice()[0]).toBe(restingDie)
    expect(angleFromFace(restingDie, 12)).toBeCloseTo(0)
    expect(restingDie.material.opacity).toBe(0.38)
  })
})
