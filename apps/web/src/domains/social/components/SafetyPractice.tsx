import { Badge, Checkbox } from '@mantine/core'
import { HelpIcon } from '#app/ui/primitives/HelpIcon'
import type { safetyPracticeOptions } from '../socialModels'
import * as styles from './SafetyPractice.css'

type SafetyPracticeOption = (typeof safetyPracticeOptions)[number]

/** Checkbox plus help icon; the icon sits beside the label so tapping it never toggles the box. */
export function SafetyPracticeCheckbox({
  disabled,
  option
}: {
  disabled?: boolean
  option: SafetyPracticeOption
}) {
  return (
    <div className={styles.row}>
      <Checkbox disabled={disabled} label={option.label} value={option.value} />
      <HelpIcon label={option.label}>{option.description}</HelpIcon>
    </div>
  )
}

export function SafetyPracticeBadge({ option }: { option: SafetyPracticeOption }) {
  return (
    <span className={styles.row}>
      <Badge variant='light'>{option.label}</Badge>
      <HelpIcon label={option.label}>{option.description}</HelpIcon>
    </span>
  )
}
