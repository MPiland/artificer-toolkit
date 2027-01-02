import { Anchor, Text } from '@mantine/core'
import { useLocation } from '@tanstack/react-router'
import type { CharacterBuilderReviewItemDto } from '@artificer-toolkit/schema/api/characterBuilder'
import { getAuthoringStepHref } from '#forms/layout/authoringSearch'
import * as styles from './characterChoices.css'

/** Choices to make or fix. Each opens its step and moves to the choice's own control. */
export function CharacterChoiceLinks({
  items,
  onOpen
}: {
  items: CharacterBuilderReviewItemDto[]
  onOpen: (item: CharacterBuilderReviewItemDto) => void
}) {
  const currentHref = useLocation({ select: (location) => location.href })

  return (
    <ul className={styles.choiceLinks}>
      {items.map((item) => (
        <li
          key={`${item.choice?.id}:${item.message}`}
          className={
            item.severity === 'warning'
              ? `${styles.choiceLinkItem} ${styles.choiceLinkWarning}`
              : styles.choiceLinkItem
          }
        >
          {item.choice ? (
            <Anchor
              className={styles.choiceLink}
              href={getAuthoringStepHref(currentHref, item.sectionId)}
              onClick={(event) => {
                if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
                event.preventDefault()
                onOpen(item)
              }}
            >
              {item.choice.title}
            </Anchor>
          ) : null}
          <Text component='span' size='sm'>
            {item.message}
          </Text>
        </li>
      ))}
    </ul>
  )
}
