import { useLayoutEffect, useRef } from 'react'
import { Text } from '@mantine/core'
import { MoveRight, Shield } from 'lucide-react'
import { EncounterActorHealth } from './EncounterActorHealth'
import { CampaignVttTokenStatusRows } from './CampaignVttTokenStatusRows'
import { TARGETING_DRAWER_REM } from './vttTargeting.model'
import { placeVttTokenCard, type VttTokenCard } from './vttTokenCard.model'
import * as styles from './CampaignVttTokenCard.css'

/** The quick look at the token under the pointer or keyboard focus, placed beside it in the map. */
export function CampaignVttTokenCard({
  card,
  targetText,
  tokenRect
}: {
  card: VttTokenCard
  /** While targeting, how the action reaches this creature. */
  targetText: string | null
  /** Where the token sits in the map frame now; undefined while the map is not drawn. */
  tokenRect: () => Parameters<typeof placeVttTokenCard>[0] | undefined
}) {
  const section = useRef<HTMLElement>(null)
  // Placed after every render, as the card's size follows what it lists.
  useLayoutEffect(() => {
    const element = section.current
    const frame = element?.parentElement
    const token = tokenRect()
    if (!element || !frame || !token) return
    const { x, y } = placeVttTokenCard(
      token,
      { height: element.offsetHeight, width: element.offsetWidth },
      {
        height: frame.clientHeight,
        width: targetText === null ? frame.clientWidth : widthBesideTargetList(frame)
      }
    )
    element.style.left = `${x}px`
    element.style.top = `${y}px`
  })
  const { health } = card
  return (
    <section aria-label={`${card.name} statuses`} className={styles.card} ref={section}>
      <div className={styles.identity}>
        {card.artUrl ? <img alt='' className={styles.picture} src={card.artUrl} /> : null}
        <div>
          <Text fw={650} size='sm'>
            {card.name}
          </Text>
          {card.dispositionLabel ? <Text size='xs'>{card.dispositionLabel}</Text> : null}
        </div>
      </div>
      {health?.viewer === 'GM' ? (
        <div>
          <div className={styles.spread}>
            <Text size='xs'>Hit points</Text>
            <Text size='xs'>
              <Text component='strong' fw={700} inherit size='md'>
                {health.current}
              </Text>{' '}
              of {health.maximum}
            </Text>
          </div>
          <EncounterActorHealth health={{ level: 'BAR', ratio: health.ratio }} label={card.name} />
          {health.temporary > 0 ? (
            <Text size='xs'>{health.temporary} temporary hit points</Text>
          ) : null}
        </div>
      ) : null}
      {health?.viewer === 'PLAYER' ? (
        <div>
          <EncounterActorHealth health={health.health} label={card.name} />
        </div>
      ) : null}
      {card.armorClass !== null || card.speed ? (
        <div className={styles.stats}>
          {card.armorClass !== null ? (
            <Text size='xs'>
              <Shield aria-hidden size={14} /> Armor <strong>{card.armorClass}</strong>
            </Text>
          ) : null}
          {card.speed ? (
            <Text size='xs'>
              <MoveRight aria-hidden size={14} /> Speed <strong>{card.speed}</strong>
            </Text>
          ) : null}
        </div>
      ) : null}
      {card.attacks.length ? (
        <ul aria-label='Attacks' className={styles.attacks}>
          {card.attacks.map((attack) => (
            <li className={styles.spread} key={attack.key}>
              <Text fw={650} size='xs'>
                {attack.name}
              </Text>
              <Text className={styles.attackText} size='xs'>
                {attack.text}
              </Text>
            </li>
          ))}
          {card.moreAttacks ? (
            <li>
              <Text size='xs'>
                {card.moreAttacks} more {card.moreAttacks === 1 ? 'attack' : 'attacks'}
              </Text>
            </li>
          ) : null}
        </ul>
      ) : null}
      {card.statuses.length ? <CampaignVttTokenStatusRows statuses={card.statuses} /> : null}
      {targetText ? (
        <Text aria-live='polite' role='status' size='xs'>
          {targetText}
        </Text>
      ) : null}
    </section>
  )
}

/** The map frame's width that the target list does not cover. */
function widthBesideTargetList(frame: HTMLElement): number {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
  const listStart = window.innerWidth - Math.min(TARGETING_DRAWER_REM * rem, window.innerWidth)
  return Math.min(frame.clientWidth, listStart - frame.getBoundingClientRect().left)
}
