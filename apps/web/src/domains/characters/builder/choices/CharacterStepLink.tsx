import type { ReactNode } from 'react'
import { Anchor } from '@mantine/core'
import { useLocation } from '@tanstack/react-router'
import type { CharacterBuilderReviewItemDto } from '@artificer-toolkit/schema/api/characterBuilder'
import { getAuthoringStepHref } from '#forms/layout/authoringSearch'
import * as styles from './characterChoices.css'

/** Where the Builder shows a choice, a feature or a proficiency group. */
export type CharacterBuilderTarget = { id: string } & Pick<
  CharacterBuilderReviewItemDto,
  'sectionId'
>

/** Opens a step at one choice or feature. With a modifier key the browser opens the step itself. */
export function CharacterStepLink({
  children,
  onOpen,
  target
}: {
  children: ReactNode
  onOpen: (target: CharacterBuilderTarget) => void
  target: CharacterBuilderTarget
}) {
  const href = useLocation({
    select: (location) => getAuthoringStepHref(location.href, target.sectionId)
  })

  return (
    <Anchor
      className={styles.choiceLink}
      href={href}
      onClick={(event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        onOpen(target)
      }}
    >
      {children}
    </Anchor>
  )
}
