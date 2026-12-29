import type { CampaignSceneStateDto } from '@artificer-toolkit/schema/api/vttScenes'
import type { ScenePoint } from '@artificer-toolkit/shared/vtt'
import type * as Pixi from 'pixi.js'
import { destroyChildren, lightTintAlpha } from './vttSceneRenderer.model'

/** The coloured glow lights cast on the map. A light near the edge glows no further than the map. */
export function createVttLightGlow(pixi: typeof Pixi) {
  const layer = new pixi.Container()
  const shapes = new pixi.Container()
  const mapArea = new pixi.Graphics()
  shapes.mask = mapArea
  layer.addChild(shapes, mapArea)

  return {
    layer,
    /** One shape for each radius of each light, labelled with that radius. */
    shapes,
    reset(map: CampaignSceneStateDto['map']): void {
      destroyChildren(shapes)
      mapArea.clear().rect(0, 0, map.width, map.height).fill(0xffffff)
    },
    add(
      points: readonly ScenePoint[],
      light: CampaignSceneStateDto['lights'][number],
      radius: 'bright' | 'dim'
    ): void {
      shapes.addChild(
        new pixi.Graphics({ label: radius })
          .poly(points.flatMap((point) => [point.x, point.y]))
          .fill({ alpha: lightTintAlpha(light), color: light.color })
      )
    }
  }
}
