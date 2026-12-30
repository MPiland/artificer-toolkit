import type * as Pixi from 'pixi.js'
import type { ColorMatrix, Filter, Renderer, RenderTexture, Sprite } from 'pixi.js'
import {
  feetInSceneUnit,
  sceneDistanceAsCoordinateLength,
  type CampaignSceneState
} from '@artificer-toolkit/shared/vtt'
import { darkvisionColorMatrix, nightColorMatrix } from './vttSceneRenderer.model'

/** How far the edge of light and sight fades across (D239): about a third of a 5-foot square. */
const sightEdgeFeet = 1.75

/** How sight looks on the map: darkvision greys, the night tint and soft edges between them. */
export function createVttSightLook(pixi: typeof Pixi, renderer: Renderer) {
  const colorFilter = (matrix: ColorMatrix): Filter => {
    const filter = new pixi.ColorMatrixFilter()
    filter.matrix = matrix
    return filter
  }
  const edgeBlur = new pixi.BlurFilter()
  // Ground at the map's edge must not fade into the emptiness beyond it.
  edgeBlur.repeatEdgePixels = true
  const softened = new Map<Sprite, RenderTexture>()

  return {
    darkvision: colorFilter(darkvisionColorMatrix),
    night: colorFilter(nightColorMatrix),
    /** Shows a lighting texture on its sprite with soft edges; the texture itself stays exact. */
    showSoftened(
      sprite: Sprite,
      texture: RenderTexture,
      { grid, map }: Pick<CampaignSceneState, 'grid' | 'map'>
    ): void {
      const { height, width } = texture
      const edge = sceneDistanceAsCoordinateLength(grid, feetInSceneUnit(sightEdgeFeet, grid.unit))
      // A blurred edge fades across about six times the blur's strength.
      edgeBlur.strength = (edge * width) / map.width / 6
      const picture = new pixi.Container({
        children: [new pixi.Sprite(texture)],
        filters: [edgeBlur]
      })
      picture.filterArea = new pixi.Rectangle(0, 0, width, height)
      const previous = softened.get(sprite)
      const reusable = previous?.width === width && previous.height === height
      const drawn = reusable ? previous : pixi.RenderTexture.create({ height, width })
      // Pixi multiplies a mask's red by its alpha, so a mask fades evenly only when it is opaque.
      const isMask = sprite.parent?.mask === sprite
      renderer.render({
        clear: true,
        clearColor: [0, 0, 0, isMask ? 1 : 0],
        container: picture,
        target: drawn
      })
      picture.destroy({ children: true })
      sprite.texture = drawn
      sprite.scale.set(map.width / width)
      softened.set(sprite, drawn)
      if (!reusable) previous?.destroy(true)
    },
    destroy(): void {
      for (const texture of softened.values()) texture.destroy(true)
      softened.clear()
    }
  }
}
