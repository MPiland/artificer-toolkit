import type { Texture } from 'pixi.js'

interface TextureAssets {
  load(url: string): Promise<Texture>
  unload(url: string): Promise<void>
}

/** How many tabletops hold each picture: Pixi keeps one copy per URL for the whole page. */
const holdersByUrl = new Map<string, number>()
/** Pictures being unloaded: Pixi hands out the old copy until it destroys it, so a load waits. */
const unloadingByUrl = new Map<string, Promise<void>>()

/**
 * The pictures one tabletop holds. A picture is held from the moment it is asked for, and is
 * unloaded only when the last tabletop drawing it lets go, so closing one never takes a picture
 * away from another.
 */
export function createSharedTextures(assets: TextureAssets) {
  const held = new Set<string>()

  function release(url: string): void {
    if (!held.delete(url)) return
    const others = (holdersByUrl.get(url) ?? 1) - 1
    if (others > 0) {
      holdersByUrl.set(url, others)
      return
    }
    holdersByUrl.delete(url)
    // A load may still be waiting for an earlier unload: this one follows it, so nothing stays.
    const earlier = unloadingByUrl.get(url)
    const unloading = (earlier ? earlier.then(() => assets.unload(url)) : assets.unload(url))
      // A picture that failed to load has nothing to unload.
      .catch(() => undefined)
      .then(() => {
        if (unloadingByUrl.get(url) === unloading) unloadingByUrl.delete(url)
      })
    unloadingByUrl.set(url, unloading)
  }

  return {
    load(url: string): Promise<Texture> {
      if (!held.has(url)) {
        held.add(url)
        holdersByUrl.set(url, (holdersByUrl.get(url) ?? 0) + 1)
      }
      const unloading = unloadingByUrl.get(url)
      return unloading ? unloading.then(() => assets.load(url)) : assets.load(url)
    },
    release,
    releaseAll(): void {
      for (const url of [...held]) release(url)
    }
  }
}
