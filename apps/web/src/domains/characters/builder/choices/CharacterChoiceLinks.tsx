import { Text } from '@mantine/core'
import type { CharacterBuilderReviewItemDto } from '@artificer-toolkit/schema/api/characterBuilder'
import { CharacterStepLink, type CharacterBuilderTarget } from './CharacterStepLink'
import * as styles from './characterChoices.css'

/** Choices to make or fix. Each opens its step and moves to the choice's own control. */
export function CharacterChoiceLinks({
  items,
  onOpen
}: {
  items: CharacterBuilderReviewItemDto[]
  onOpen: (target: CharacterBuilderTarget) => void
}) {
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
            <CharacterStepLink
              className={styles.choiceLink}
              target={{ id: item.choice.id, sectionId: item.sectionId }}
              onOpen={onOpen}
            >
              {item.choice.title}
            </CharacterStepLink>
          ) : null}
          <Text component='span' size='sm'>
            {item.message}
          </Text>
        </li>
      ))}
    </ul>
  )
}
