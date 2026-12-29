import type { Texture } from 'pixi.js'
import { describe, expect, it, vi } from 'vitest'
import { createSharedTextures } from './vttSharedTextures'

const mapUrl = 'https://media.test/map.webp'
const pixiAssets = () => ({
  load: vi.fn(() => new Promise<Texture>(() => {})),
  unload: vi.fn(() => Promise.resolve())
})

interface Picture {
  destroyed: boolean
}

/**
 * Pixi's loading as the page sees it: one picture per URL, and an unload that destroys the picture
 * only once `finishUnloads` lets it, until which asking for the URL hands out the same picture.
 */
function slowUnloadingPixi() {
  const loaded = new Map<string, Picture>()
  let finish: (() => void)[] = []
  return {
    loaded,
    assets: {
      load: vi.fn(async (url: string) => {
        const picture = loaded.get(url) ?? { destroyed: false }
        loaded.set(url, picture)
        return picture as unknown as Texture
      }),
      unload: vi.fn(
        (url: string) =>
          new Promise<void>((resolve) => {
            finish.push(() => {
              const picture = loaded.get(url)
              if (picture) picture.destroyed = true
              loaded.delete(url)
              resolve()
            })
          })
      )
    },
    async finishUnloads() {
      while (finish.length > 0) {
        const due = finish
        finish = []
        for (const settle of due) settle()
        await new Promise((resolve) => setTimeout(resolve))
      }
    }
  }
}

describe('createSharedTextures', () => {
  it('gives a tabletop opened while the picture is still unloading one that stays', async () => {
    const url = 'https://media.test/reopened.webp'
    const pixi = slowUnloadingPixi()
    const closing = createSharedTextures(pixi.assets)
    await closing.load(url)
    closing.releaseAll()

    const reopened = createSharedTextures(pixi.assets).load(url)
    await pixi.finishUnloads()
    expect(await reopened).toEqual({ destroyed: false })
    expect(pixi.loaded.get(url)).toBe(await reopened)
  })

  it('leaves no picture behind for a tabletop closed again while it waits', async () => {
    const url = 'https://media.test/closed-again.webp'
    const pixi = slowUnloadingPixi()
    const closing = createSharedTextures(pixi.assets)
    await closing.load(url)
    closing.releaseAll()

    const reopened = createSharedTextures(pixi.assets)
    void reopened.load(url)
    reopened.releaseAll()
    await pixi.finishUnloads()
    expect(pixi.loaded.size).toBe(0)

    const again = await createSharedTextures(pixi.assets).load(url)
    await pixi.finishUnloads()
    expect(again).toEqual({ destroyed: false })
  })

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
