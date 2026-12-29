import type * as Pixi from 'pixi.js'
import type { Container, Graphics, Texture } from 'pixi.js'

const tokenArtLabel = 'token-art'

/** A token's picture, filling the token's round shape. */
export function createTokenArt(
  pixi: typeof Pixi,
  texture: Texture,
  radius: { x: number; y: number }
): Graphics {
  // A portrait is far larger than its token; without mipmaps it shrinks into noise.
  texture.source.autoGenerateMipmaps = true
  const art = new pixi.Graphics()
    .ellipse(0, 0, Math.max(1, radius.x), Math.max(1, radius.y))
    .fill({ color: 0xffffff, texture, textureSpace: 'local' })
  art.label = tokenArtLabel
  return art
}

/** Where a token's loaded picture is drawn, or null while it has none. */
export function tokenArtDiagnostics(pixi: typeof Pixi, visual: Container) {
  const art = visual.getChildByLabel(tokenArtLabel)
  if (!(art instanceof pixi.Graphics)) return null
  const { height, width } = art.getLocalBounds()
  return {
    coversCenter: art.containsPoint({ x: 0, y: 0 }),
    coversCorner: art.containsPoint({ x: width * 0.45, y: height * 0.45 })
  }
}
