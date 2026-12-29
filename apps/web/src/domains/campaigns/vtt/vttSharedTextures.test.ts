import type { Texture } from 'pixi.js'
import { describe, expect, it, vi } from 'vitest'
import { createSharedTextures } from './vttSharedTextures'

const mapUrl = 'https://media.test/map.webp'
const pixiAssets = () => ({
  load: vi.fn(() => new Promise<Texture>(() => {})),
  unload: vi.fn(() => Promise.resolve())
})

describe('createSharedTextures', () => {
  it('keeps a picture that another tabletop has asked for until both let go', () => {
    const assets = pixiAssets()
    const closing = createSharedTextures(assets)
    const opening = createSharedTextures(assets)
    void closing.load(mapUrl)
    void opening.load(mapUrl)

    closing.releaseAll()
    expect(assets.unload).not.toHaveBeenCalled()

    opening.releaseAll()
    expect(assets.unload).toHaveBeenCalledExactlyOnceWith(mapUrl)
  })

  it('counts one tabletop once however often it asks', () => {
    const assets = pixiAssets()
    const tabletop = createSharedTextures(assets)
    void tabletop.load(mapUrl)
    void tabletop.load(mapUrl)

    tabletop.release(mapUrl)
    tabletop.release(mapUrl)
    expect(assets.unload).toHaveBeenCalledExactlyOnceWith(mapUrl)
  })
})
