import { Material, Mesh, Quaternion, type BufferGeometry, type Object3D } from 'three'
import { getVertices, type VisualDie } from './dice3d.utils'

/** The areas every die model keeps apart, so a style is one material per area. */
export const DIE_PARTS = ['body', 'edge', 'number', 'accent'] as const
export type DiePart = (typeof DIE_PARTS)[number]

export interface DieModel {
  colliderVertices: Float32Array
  geometries: Record<DiePart, BufferGeometry>
  /** For each face value, the orientation that shows it upright to the viewer. */
  restingRotations: Map<number, Quaternion>
  scale: number
}

const DIE_RADIUS = 1.1
const VALUE_NODE = /^value_(\d+)$/

/** Reads a model built by `apps/web/scripts/buildDiceModels.py`. */
export function readDieModel(scene: Object3D, die: VisualDie['die']): DieModel {
  const meshes = new Map<string, Mesh>()
  const restingRotations = new Map<number, Quaternion>()
  scene.traverse((node) => {
    if (node instanceof Mesh && node.material instanceof Material) {
      meshes.set(node.material.name, node)
    }
    const value = VALUE_NODE.exec(node.name)?.[1]
    // The node holds the face's own axes; turning the die back by them brings the face upright.
    if (value) restingRotations.set(Number(value), node.quaternion.clone().invert())
  })
  const geometryOf = (part: DiePart) => {
    const mesh = meshes.get(part)
    if (!mesh) throw new Error(`The d${die} model is missing its ${part}.`)
    return mesh.geometry
  }
  const geometries = {
    body: geometryOf('body'),
    edge: geometryOf('edge'),
    number: geometryOf('number'),
    accent: geometryOf('accent')
  }
  // The edges are the outermost part, so they alone give the die's outline.
  const outline = getVertices(geometries.edge.attributes.position)
  let radius = 0
  for (let index = 0; index < outline.length; index += 3) {
    radius = Math.max(radius, Math.hypot(outline[index], outline[index + 1], outline[index + 2]))
  }
  const scale = DIE_RADIUS / radius
  return {
    colliderVertices: outline.map((coordinate) => coordinate * scale),
    geometries,
    restingRotations,
    scale
  }
}

export function getRestingRotation(model: DieModel, die: VisualDie['die'], faceValue: number) {
  const rotation = model.restingRotations.get(faceValue)
  if (!rotation) throw new RangeError(`The d${die} model has no face for ${faceValue}.`)
  return rotation
}
