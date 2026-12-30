import {
  DataTexture,
  DataUtils,
  EquirectangularReflectionMapping,
  HalfFloatType,
  LinearFilter,
  MeshStandardMaterial,
  RepeatWrapping,
  type Texture
} from 'three'
import type { DiePart } from './dieModel'

/** The Forged style: hammered dark iron, brass edges and gear, numbers still hot from the forge. */
export function createForgedMaterials(grain: Texture): Record<DiePart, MeshStandardMaterial> {
  const hammered = grain.clone()
  hammered.wrapS = RepeatWrapping
  hammered.wrapT = RepeatWrapping
  const body = new MeshStandardMaterial({
    color: '#363a41',
    metalness: 0.85,
    normalMap: hammered,
    roughness: 0.46
  })
  body.normalScale.set(0.42, 0.42)
  return {
    body,
    edge: new MeshStandardMaterial({ color: '#d99a45', metalness: 1, roughness: 0.3 }),
    number: new MeshStandardMaterial({
      color: '#3a1200',
      emissive: '#ff5c00',
      metalness: 0,
      roughness: 0.8
    }),
    accent: new MeshStandardMaterial({ color: '#b87a35', metalness: 1, roughness: 0.42 })
  }
}

/** Seconds a landed die's numbers take to cool back to their resting glow. */
export const FLARE_SECONDS = 1.1
const FLARE_RISE_SECONDS = 0.1
const FLARE_PEAK = 3.2

/** How strongly the numbers glow, from the time since the die came to rest: 1 is at rest. */
export function numberGlow(secondsSinceLanding: number) {
  if (secondsSinceLanding <= 0 || secondsSinceLanding >= FLARE_SECONDS) return 1
  const heat =
    secondsSinceLanding < FLARE_RISE_SECONDS
      ? secondsSinceLanding / FLARE_RISE_SECONDS
      : (1 - (secondsSinceLanding - FLARE_RISE_SECONDS) / (FLARE_SECONDS - FLARE_RISE_SECONDS)) ** 3
  return 1 + (FLARE_PEAK - 1) * heat
}

const WIDTH = 128
const HEIGHT = 64

/**
 * What the metal reflects: a dark workshop with a cool window overhead and a forge low to one side.
 * Drawn in code, so the dice need no image download for it. Directions follow the dice table, whose
 * viewer looks down +Z.
 */
export function createForgeEnvironment(): DataTexture {
  const lamps = [
    { at: [-0.45, 0.5, 0.74], color: [9, 9.6, 10.5], tightness: 40 },
    { at: [0.8, 0.15, 0.58], color: [7, 3.1, 0.9], tightness: 22 },
    { at: [0.1, -0.85, 0.5], color: [2.6, 1.5, 0.8], tightness: 10 }
  ]
  const pixels = new Uint16Array(WIDTH * HEIGHT * 4)
  for (let row = 0; row < HEIGHT; row += 1) {
    const latitude = ((row + 0.5) / HEIGHT - 0.5) * Math.PI
    for (let column = 0; column < WIDTH; column += 1) {
      const longitude = ((column + 0.5) / WIDTH - 0.5) * 2 * Math.PI
      const x = Math.cos(latitude) * Math.cos(longitude)
      const y = Math.sin(latitude)
      const z = Math.cos(latitude) * Math.sin(longitude)
      const color = [0.3, 0.32, 0.37]
      for (const lamp of lamps) {
        const facing = x * lamp.at[0] + y * lamp.at[1] + z * lamp.at[2]
        const strength = Math.exp((facing / Math.hypot(...lamp.at) - 1) * lamp.tightness)
        lamp.color.forEach((channel, index) => (color[index] += channel * strength))
      }
      const offset = (row * WIDTH + column) * 4
      color.forEach((channel, index) => {
        pixels[offset + index] = DataUtils.toHalfFloat(channel)
      })
      pixels[offset + 3] = DataUtils.toHalfFloat(1)
    }
  }
  const texture = new DataTexture(pixels, WIDTH, HEIGHT, undefined, HalfFloatType)
  texture.mapping = EquirectangularReflectionMapping
  texture.magFilter = LinearFilter
  texture.minFilter = LinearFilter
  texture.needsUpdate = true
  return texture
}
