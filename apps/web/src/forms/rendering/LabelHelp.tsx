import { HelpIcon } from '#app/ui/primitives/HelpIcon'
import { labelHelp, labelHelpIcon, labelHelpSpacer, toggleHelp } from './LabelHelp.css'
import * as inputStyles from '#ui/primitives/Select/Select.css'
import type { ReactNode } from 'react'

/**
 * Puts a field's help beside a label that is drawn inside a control or a button, where a second
 * button may not go. An unseen copy of the label text places the icon.
 */
export function LabelHelp({
  children,
  help,
  label,
  required,
  at = 'field'
}: {
  children: ReactNode
  help: string | undefined
  label: string
  required?: boolean
  /** What draws the label: a control above its input, a collapsed row, or a switch. */
  at?: 'field' | 'row' | 'toggle'
}) {
  if (!help) return children
  if (at === 'toggle') {
    return (
      <div className={toggleHelp}>
        {children}
        <HelpIcon label={label}>{help}</HelpIcon>
      </div>
    )
  }
  return (
    <div className={labelHelp}>
      {children}
      <span className={labelHelpIcon[at]}>
        <span
          aria-hidden='true'
          className={at === 'field' ? `${inputStyles.label} ${labelHelpSpacer}` : labelHelpSpacer}
          data-label={required ? `${label} *` : label}
        />
        <HelpIcon label={label}>{help}</HelpIcon>
      </span>
    </div>
  )
}
