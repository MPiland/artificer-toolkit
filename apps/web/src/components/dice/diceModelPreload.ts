import { useLoader } from '@react-three/fiber'
import { TextureLoader } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { parseRollExpression } from '@artificer-toolkit/shared/rolls'
import type { VisualDie } from './dice3d.utils'

export const DICE_GRAIN_URL = '/models/dice-grain.webp'

export function dieModelUrl(die: VisualDie['die']) {
  return `/models/d${die}.glb`
}

export function preloadDiceModels(expression: string) {
  const diceTypes = [...new Set(parseRollExpression(expression).terms.map((term) => term.die))]
  useLoader.preload(GLTFLoader, diceTypes.map(dieModelUrl))
  useLoader.preload(TextureLoader, DICE_GRAIN_URL)
}
