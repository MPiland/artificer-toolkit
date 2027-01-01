import type * as Pixi from 'pixi.js'
import type { Container } from 'pixi.js'
import type { VttTokenPresentation } from './vttSceneRenderer.model'

export const tokenCrosshairLabel = 'token-crosshair'
export const tokenTargetableLabel = 'token-targetable'

/** The crosshair on a marked token, and the ring on one the caster can pick. */
export function addTokenTargetMarks(
  pixi: typeof Pixi,
  visual: Container,
  token: { height: number; width: number },
  { marked, targetable }: Pick<VttTokenPresentation, 'marked' | 'targetable'>
): void {
  if (marked) {
    const crosshair = new pixi.Graphics()
      .moveTo(-token.width / 2 - 5, 0)
      .lineTo(token.width / 2 + 5, 0)
      .moveTo(0, -token.height / 2 - 5)
      .lineTo(0, token.height / 2 + 5)
      .stroke({ alpha: 0.9, color: 0x22b8cf, width: 2 })
    crosshair.label = tokenCrosshairLabel
    visual.addChild(crosshair)
  }
  if (targetable) {
    const ring = new pixi.Graphics()
      .ellipse(0, 0, token.width / 2 + 14, token.height / 2 + 14)
      .stroke({ alpha: 0.95, color: 0xfab005, width: 3 })
    ring.label = tokenTargetableLabel
    visual.addChild(ring)
  }
}
