import { Vector3 } from 'three'
import type { VisualDie } from './dice3d.utils'
import { getRestingRotation, readDieModel } from './dieModel'
import { loadShippedDie } from './dieModel.fixtures'

const upTo = (count: number) => Array.from({ length: count }, (_, index) => index + 1)
const digits = Array.from({ length: 10 }, (_, index) => index)

const DICE: [VisualDie['die'], number[]][] = [
  [4, upTo(4)],
  [6, upTo(6)],
  [8, upTo(8)],
  [10, digits],
  [12, upTo(12)],
  [20, upTo(20)],
  [100, digits.map((digit) => digit * 10)]
]

describe.each(DICE)('the d%i model', (die, values) => {
  it('has a resting rotation for exactly the values the die can show', async () => {
    const model = readDieModel(await loadShippedDie(die), die)

    expect([...model.restingRotations.keys()].sort((left, right) => left - right)).toEqual(values)
    expect(() => getRestingRotation(model, die, 101)).toThrow(RangeError)
  })

  it('fits the same size as every other die', async () => {
    const { colliderVertices } = readDieModel(await loadShippedDie(die), die)
    let radius = 0
    for (let index = 0; index < colliderVertices.length; index += 3) {
      radius = Math.max(radius, Math.hypot(...colliderVertices.slice(index, index + 3)))
    }

    expect(radius).toBeCloseTo(1.1)
  })

  it('spreads the metal grain across its body', async () => {
    const { uv } = readDieModel(await loadShippedDie(die), die).geometries.body.attributes
    const across = Array.from({ length: uv.count }, (_, index) => uv.getX(index))

    expect(Math.max(...across) - Math.min(...across)).toBeGreaterThan(0.5)
  })

  it('shows the value to the viewer, and never the same way twice', async () => {
    const model = readDieModel(await loadShippedDie(die), die)
    const poses = new Set<string>()
    const vertex = new Vector3()

    for (const value of values) {
      const rotation = getRestingRotation(model, die, value)
      expect(rotation.length()).toBeCloseTo(1)

      const outline: Vector3[] = []
      for (let index = 0; index < model.colliderVertices.length; index += 3) {
        outline.push(
          vertex.fromArray(model.colliderVertices, index).applyQuaternion(rotation).clone()
        )
      }
      const nearest = Math.max(...outline.map((point) => point.z))
      const face = outline.filter((point) => nearest - point.z < 0.02)
      const spread = (axis: 'x' | 'y') =>
        Math.max(...face.map((point) => point[axis])) -
        Math.min(...face.map((point) => point[axis]))
      const faceWidth = Math.min(spread('x'), spread('y'))
      // A d4 is read at its top corner; every other die is read on the face turned to the viewer.
      if (die === 4) expect(faceWidth).toBeLessThan(0.1)
      else expect(faceWidth).toBeGreaterThan(0.4)

      poses.add(
        rotation
          .toArray()
          .map((part) => part.toFixed(3))
          .join()
      )
    }
    expect(poses.size).toBe(values.length)
  })
})
