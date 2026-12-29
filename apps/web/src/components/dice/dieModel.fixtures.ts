import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Group } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { VisualDie } from './dice3d.utils'

/** Loads the model file the app ships for a die. */
export async function loadShippedDie(die: VisualDie['die']): Promise<Group> {
  const file = readFileSync(resolve(import.meta.dirname, `../../../public/models/d${die}.glb`))
  const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(file).buffer, '')
  return scene
}
