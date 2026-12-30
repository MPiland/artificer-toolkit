import type { BufferAttribute, InterleavedBufferAttribute } from 'three'
import type { RollResultDto } from '@artificer-toolkit/schema/api/rolls'

export type VisualDie = {
  die: 4 | 6 | 8 | 10 | 12 | 20 | 100
  faceValue: number
  id: string
  kept: boolean
}

type MotionVector = { x: number; y: number; z: number }

export function isDieNearlyStill(linearVelocity: MotionVector, angularVelocity: MotionVector) {
  const linearSpeedSquared = linearVelocity.x ** 2 + linearVelocity.y ** 2 + linearVelocity.z ** 2
  const angularSpeedSquared =
    angularVelocity.x ** 2 + angularVelocity.y ** 2 + angularVelocity.z ** 2
  return linearSpeedSquared <= 0.36 && angularSpeedSquared <= 1
}

const LAUNCH_SPACING = 2.4
const LAUNCH_WALL_GAP = 2
const LAUNCH_HEIGHT = 3

/**
 * Where a die starts its throw: up to four across from the table's top left corner. Dice that do
 * not fit across or down a small table start above the others, so none starts outside its walls.
 */
export function getLaunchPosition(
  index: number,
  width: number,
  height: number
): [x: number, y: number, z: number] {
  const fit = (size: number) =>
    Math.floor(Math.max(size - LAUNCH_WALL_GAP * 2, 0) / LAUNCH_SPACING) + 1
  const columns = Math.min(fit(width), 4)
  const rows = fit(height)
  const row = Math.floor(index / columns)
  return [
    -Math.max(width / 2 - LAUNCH_WALL_GAP, 0) + (index % columns) * LAUNCH_SPACING,
    Math.max(height / 2 - LAUNCH_WALL_GAP, 0) - (row % rows) * LAUNCH_SPACING,
    LAUNCH_HEIGHT + Math.floor(row / rows) * LAUNCH_SPACING
  ]
}

export function getVertices(position: BufferAttribute | InterleavedBufferAttribute) {
  const vertices = new Float32Array(position.count * 3)
  for (let index = 0; index < position.count; index += 1) {
    const offset = index * 3
    vertices[offset] = position.getX(index)
    vertices[offset + 1] = position.getY(index)
    vertices[offset + 2] = position.getZ(index)
  }
  return vertices
}

type RollTermEvidence = RollResultDto['evidence']['terms'][number]

function isKeptRoll(term: RollTermEvidence, rollIndex: number) {
  return term.keptRollIndexes
    ? term.keptRollIndexes.includes(rollIndex)
    : term.keptRollIndex == null || term.keptRollIndex === rollIndex
}

function toVisualDice(
  term: RollTermEvidence,
  values: number[],
  getId: (rollIndex: number) => string,
  revealSelection = true
) {
  return values.flatMap<VisualDie>((value, rollIndex) => {
    const id = getId(rollIndex)
    const kept = revealSelection ? isKeptRoll(term, rollIndex) : true
    if (term.die !== 100) {
      return [
        {
          die: term.die,
          faceValue: term.die === 10 && value === 10 ? 0 : value,
          id,
          kept
        }
      ]
    }

    const percentile = value === 100 ? 0 : Math.floor(value / 10) * 10
    const ones = value === 100 ? 0 : value % 10
    return [
      { die: 100 as const, faceValue: percentile, id: `${id}:percentile`, kept },
      { die: 10 as const, faceValue: ones, id: `${id}:ones`, kept }
    ]
  })
}

export function getVisualDiceStages(roll: RollResultDto): VisualDie[][] {
  const stageCount = Math.max(
    1,
    ...roll.evidence.terms.flatMap(
      (term) => term.rollSequences?.map((sequence) => sequence.length) ?? [1]
    )
  )

  const playbackStages = Array.from({ length: stageCount }, (_, stageIndex) =>
    roll.evidence.terms.flatMap<VisualDie>((term, termIndex) => {
      if (!term.rollSequences) {
        return toVisualDice(
          term,
          term.rolls,
          (rollIndex) => `${roll.id}:${termIndex}:${rollIndex}`,
          false
        )
      }

      const attemptIndexes = term.rollSequences.map((sequence) =>
        Math.min(stageIndex, sequence.length - 1)
      )
      const values = term.rollSequences.map(
        (sequence, rollIndex) => sequence[attemptIndexes[rollIndex]] ?? sequence.at(-1)!
      )
      return toVisualDice(
        term,
        values,
        (rollIndex) => `${roll.id}:${termIndex}:${rollIndex}:attempt:${attemptIndexes[rollIndex]}`,
        false
      )
    })
  )

  const settledDice = roll.evidence.terms.flatMap<VisualDie>((term, termIndex) => {
    const sequences = term.rollSequences
    return toVisualDice(term, term.rolls, (rollIndex) => {
      const sequence = sequences?.[rollIndex]
      return sequence
        ? `${roll.id}:${termIndex}:${rollIndex}:attempt:${sequence.length - 1}`
        : `${roll.id}:${termIndex}:${rollIndex}`
    })
  })

  return [...playbackStages, settledDice]
}
