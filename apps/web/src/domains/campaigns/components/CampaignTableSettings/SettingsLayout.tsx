import { Title } from '@mantine/core'
import { type ReactNode, useId } from 'react'
import { HelpIcon } from '#app/ui/primitives/HelpIcon'
import * as styles from './CampaignTableSettings.css'

export function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  const titleId = useId()
  return (
    <section aria-labelledby={titleId} className={styles.section}>
      <Title id={titleId} order={3}>
        {title}
      </Title>
      {children}
    </section>
  )
}

/**
 * One setting per row. The label and its help icon sit in a fixed copy column and the control in a
 * fixed control column, so label length never moves a control. `wide` stacks a long control, such
 * as a textarea, under its label.
 */
export function SettingRow({
  children,
  help,
  label,
  wide = false
}: {
  children: (controlId: string) => ReactNode
  help?: string
  label: string
  wide?: boolean
}) {
  const controlId = useId()
  return (
    <div className={wide ? styles.wideRow : styles.row}>
      <div className={styles.rowCopy}>
        <label className={styles.rowLabel} htmlFor={controlId}>
          {label}
        </label>
        {help ? <HelpIcon label={label}>{help}</HelpIcon> : null}
      </div>
      <div className={styles.rowControl}>{children(controlId)}</div>
    </div>
  )
}
