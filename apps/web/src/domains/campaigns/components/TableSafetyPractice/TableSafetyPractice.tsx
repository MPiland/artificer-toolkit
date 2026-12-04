import { Badge, Checkbox } from '@mantine/core'
import { HelpIcon } from '#app/ui/primitives/HelpIcon'
import type { tableSafetyPracticeOptions } from '../../tableSafetyPractices'
import * as styles from './TableSafetyPractice.css'

type TableSafetyPracticeOption = (typeof tableSafetyPracticeOptions)[number]

/** Checkbox plus help icon; the icon sits beside the label so tapping it never toggles the box. */
export function TableSafetyPracticeCheckbox({
  disabled,
  option
}: {
  disabled?: boolean
  option: TableSafetyPracticeOption
}) {
  return (
    <div className={styles.row}>
      <Checkbox disabled={disabled} label={option.label} value={option.value} />
      <HelpIcon label={option.label}>{option.description}</HelpIcon>
    </div>
  )
}

export function TableSafetyPracticeBadge({ option }: { option: TableSafetyPracticeOption }) {
  return (
    <span className={styles.row}>
      <Badge variant='light'>{option.label}</Badge>
      <HelpIcon label={option.label}>{option.description}</HelpIcon>
    </span>
  )
}
