import { describe, expect, it } from 'vitest'
import { TOKEN_CARD_ATTACK_LIMIT, buildVttTokenCard, placeVttTokenCard } from './vttTokenCard.model'
import { tabletopGmEncounter } from './CampaignTabletop.stories.fixtures'

const card = { height: 200, width: 270 }
const frame = { height: 600, width: 900 }
const token = (x: number, y: number) => ({ height: 50, width: 50, x, y })

describe('token card placement', () => {
  it('sits right of the token, centred on it', () => {
    expect(placeVttTokenCard(token(100, 300), card, frame)).toEqual({ x: 158, y: 225 })
  })

  it('flips left at the right edge and shifts inside the frame', () => {
    expect(placeVttTokenCard(token(820, 0), card, frame)).toEqual({ x: 542, y: 8 })
    expect(placeVttTokenCard(token(820, 560), card, frame)).toEqual({ x: 542, y: 392 })
  })

  it('goes below or above the token when neither side has room', () => {
    const narrow = { height: 600, width: 320 }
    expect(placeVttTokenCard(token(135, 40), card, narrow)).toEqual({ x: 25, y: 98 })
    expect(placeVttTokenCard(token(135, 500), card, narrow)).toEqual({ x: 25, y: 292 })
  })
})

describe('buildVttTokenCard', () => {
  it('lists a few attacks and counts the rest', () => {
    const actor = tabletopGmEncounter.actors[0]!
    const features = Array.from({ length: TOKEN_CARD_ATTACK_LIMIT + 2 }, (_, index) => ({
      id: `feature-${index}`,
      label: `Attack ${index}`,
      description: '',
      resource: null,
      attacks: [{ attackBonus: -1, damage: [] }]
    }))

    const result = buildVttTokenCard({
      actor: { ...actor, features },
      damageTypes: undefined,
      label: actor.label,
      presentation: undefined
    })

    expect(result.attacks).toHaveLength(TOKEN_CARD_ATTACK_LIMIT)
    expect(result.attacks[0]!.text).toBe('-1 to hit')
    expect(result.moreAttacks).toBe(2)
  })
})
