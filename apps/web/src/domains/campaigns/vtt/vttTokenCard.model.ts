import type {
  EncounterFeatureAttackDto,
  EncounterGmActorDto,
  EncounterPlayerProjectionDto
} from '@artificer-toolkit/schema/api/encounters'
import type { PlayerActorHealthDto } from '@artificer-toolkit/schema/api/healthDisplay'
import type { DiceExpressionDto } from '@artificer-toolkit/schema/shared/dice'
import type { SystemAuthoredDto } from '@artificer-toolkit/schema/vocabulary/system'
import { formatSpeedList } from '../components/encounterStatBlock.utils'
import type { VttTokenPresentation } from './vttSceneRenderer.model'

export type VttTokenCardActor = EncounterGmActorDto | EncounterPlayerProjectionDto['actors'][number]

export const TOKEN_CARD_ATTACK_LIMIT = 4
const CARD_GAP = 8

type VttTokenCardHealth =
  | { viewer: 'GM'; current: number; maximum: number; temporary: number; ratio: number }
  | { viewer: 'PLAYER'; health: PlayerActorHealthDto }

export interface VttTokenCard {
  armorClass: number | null
  artUrl: string | null
  attacks: { key: string; name: string; text: string }[]
  dispositionLabel: string | null
  health: VttTokenCardHealth | null
  moreAttacks: number
  name: string
  speed: string | null
  statuses: VttTokenPresentation['statuses']
}

/**
 * What a token's hover card shows. The actor is the viewer's own projection of it, so a player's
 * card holds only what the server sent that player: hit points, armor, speed and attacks exist only
 * on the GM projection, and a player's health is exactly `actor.health`.
 */
export function buildVttTokenCard({
  actor,
  damageTypes,
  label,
  presentation
}: {
  actor: VttTokenCardActor | undefined
  /** The System's damage types; undefined while it loads. */
  damageTypes: SystemAuthoredDto['damageTypes'] | undefined
  label: string
  presentation: VttTokenPresentation | undefined
}): VttTokenCard {
  const gm = actor && 'currentHitPoints' in actor ? actor : null
  const attacks = gm ? attackLines(gm, damageTypes) : []
  return {
    armorClass: gm?.statBlock?.armorClass ?? null,
    artUrl: presentation?.artUrl ?? null,
    attacks: attacks.slice(0, TOKEN_CARD_ATTACK_LIMIT),
    dispositionLabel: presentation?.dispositionLabel ?? null,
    health: actorHealth(actor),
    moreAttacks: Math.max(0, attacks.length - TOKEN_CARD_ATTACK_LIMIT),
    name: label,
    speed: gm?.statBlock?.speeds.length ? formatSpeedList(gm.statBlock.speeds) : null,
    statuses: presentation?.statuses ?? []
  }
}

function actorHealth(actor: VttTokenCardActor | undefined): VttTokenCardHealth | null {
  if (!actor) return null
  if ('currentHitPoints' in actor)
    return {
      viewer: 'GM',
      current: actor.currentHitPoints,
      maximum: actor.maxHitPoints,
      temporary: actor.tempHitPoints,
      ratio: actor.maxHitPoints ? Math.min(1, actor.currentHitPoints / actor.maxHitPoints) : 0
    }
  return actor.health ? { viewer: 'PLAYER', health: actor.health } : null
}

function attackLines(
  actor: EncounterGmActorDto,
  damageTypes: SystemAuthoredDto['damageTypes'] | undefined
): VttTokenCard['attacks'] {
  return actor.features.flatMap((feature) => {
    const rolls = feature.rollDefinitions ?? []
    const damageRolls = rolls.filter((roll) => roll.kind === 'DAMAGE')
    // A damage roll the GM makes by hand: a homebrew attack can author its damage only there.
    // With several, the card cannot tell which one a hit deals.
    const rolledDamage = damageRolls.length === 1 ? diceText(damageRolls[0]!.expression) : undefined
    const attacks = feature.attacks
    if (attacks)
      return attacks.map((attack, index) => ({
        key: `${feature.id}:${index}`,
        name:
          attack.grip && attacks.length > 1
            ? `${feature.label} (${attack.grip === 'ONE_HANDED' ? 'one hand' : 'two hands'})`
            : feature.label,
        text: attackText(attack.attackBonus, damageText(attack, damageTypes) ?? rolledDamage)
      }))
    const attackRoll = rolls.find((roll) => roll.kind === 'ATTACK')
    return attackRoll
      ? [
          {
            key: feature.id,
            name: feature.label,
            text: attackText(attackRoll.expression.modifier, rolledDamage)
          }
        ]
      : []
  })
}

function attackText(bonus: number, damage: string | undefined): string {
  const toHit = `${bonus < 0 ? '' : '+'}${bonus} to hit`
  return damage ? `${toHit}, ${damage}` : toHit
}

function damageText(
  { damage }: EncounterFeatureAttackDto,
  damageTypes: SystemAuthoredDto['damageTypes'] | undefined
): string | undefined {
  if (!damage.length) return undefined
  return damage
    .map(({ damageTypeId, expression, halfHitPointsExpression }) => {
      const type = damageTypes?.find(({ id }) => id === damageTypeId)?.label.toLowerCase()
      return [
        spaced(expression),
        halfHitPointsExpression ? `(${spaced(halfHitPointsExpression)} at half hit points)` : null,
        type ?? null
      ]
        .filter(Boolean)
        .join(' ')
    })
    .join(' plus ')
}

/** "1d6+2" reads as "1d6 + 2". */
function spaced(expression: string): string {
  return expression.replace(/(?<=\w)([+-])(?=\w)/g, ' $1 ')
}

function diceText({ count, die, modifier }: DiceExpressionDto): string {
  return spaced(`${count}d${die}${modifier ? `${modifier > 0 ? '+' : ''}${modifier}` : ''}`)
}

interface Rect {
  height: number
  width: number
  x: number
  y: number
}

type Size = Pick<Rect, 'height' | 'width'>

/**
 * Where the card goes inside the map frame: right of the token, else left of it, else below or
 * above, never over it while any side has room.
 */
export function placeVttTokenCard(token: Rect, card: Size, frame: Size): { x: number; y: number } {
  const clamp = (value: number, size: number, limit: number) =>
    Math.max(CARD_GAP, Math.min(value, limit - size - CARD_GAP))
  const right = token.x + token.width + CARD_GAP
  const left = token.x - CARD_GAP - card.width
  const beside =
    right + card.width + CARD_GAP <= frame.width ? right : left >= CARD_GAP ? left : null
  if (beside !== null)
    return {
      x: clamp(beside, card.width, frame.width),
      y: clamp(token.y + token.height / 2 - card.height / 2, card.height, frame.height)
    }
  const below = token.y + token.height + CARD_GAP
  return {
    x: clamp(token.x + token.width / 2 - card.width / 2, card.width, frame.width),
    y: clamp(
      below + card.height + CARD_GAP <= frame.height ? below : token.y - CARD_GAP - card.height,
      card.height,
      frame.height
    )
  }
}
