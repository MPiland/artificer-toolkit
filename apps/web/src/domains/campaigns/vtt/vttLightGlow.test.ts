import * as pixi from 'pixi.js'
import { describe, expect, it } from 'vitest'
import type { CampaignSceneStateDto } from '@artificer-toolkit/schema/api/vttScenes'
import { createVttLightGlow } from './vttLightGlow'

const map = { height: 900, width: 1600 } as CampaignSceneStateDto['map']
const torch = { color: '#ff9933', intensity: 1 } as CampaignSceneStateDto['lights'][number]

describe('light glow', () => {
  it('stops at the edge of the map', () => {
    const glow = createVttLightGlow(pixi)
    glow.reset(map)
    glow.add(
      [
        { x: 1400, y: -200 },
        { x: 1800, y: -200 },
        { x: 1800, y: 200 },
        { x: 1400, y: 200 }
      ],
      torch,
      'bright'
    )

    const { maxX, maxY, minX, minY } = glow.layer.getBounds()
    expect({ maxX, maxY, minX, minY }).toEqual({ maxX: 1600, maxY: 200, minX: 1400, minY: 0 })
  })
})
