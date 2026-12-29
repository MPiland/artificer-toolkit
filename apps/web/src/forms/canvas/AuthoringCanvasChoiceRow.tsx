import { useContext } from 'react'
import { Menu } from '@mantine/core'
import { ChevronDown, Plus } from 'lucide-react'
import * as selectStyles from '#ui/primitives/Select/Select.css'
import { MissingFieldMarking } from '../rendering/missingFieldMarking'
import type { CanvasField } from './authoringCanvasGraph'
import * as styles from './AuthoringCanvas.css'

/** A choice that opens its own settings: one line, with a list of what the node map offers. */
export function AuthoringCanvasChoiceRow({
  disabled,
  field,
  onChoose
}: {
  disabled: boolean
  field: CanvasField
  onChoose: (value: string | number) => void
}) {
  const failedNames = useContext(MissingFieldMarking)
  const { fieldName, node, value } = field
  const options = 'options' in node ? node.options : []
  const chosen = options.find((option) => option.value === value)
  const isFailed = failedNames?.has(fieldName)
  const missing = node.required && !field.hasContent ? (isFailed ? 'failed' : 'to-fill') : undefined

  return (
    <div className={styles.choiceRow} data-field-name={fieldName} data-missing={missing}>
      <span className={styles.fieldRowLabel}>
        {node.label}
        {node.required ? <span aria-hidden='true'> *</span> : null}
      </span>
      <span className={styles.fieldRowValue}>
        {chosen?.label ??
          (missing ? (missing === 'failed' ? 'Required' : 'To fill in') : 'Not set')}
      </span>
      <Menu position='right-start' withinPortal classNames={{ dropdown: selectStyles.dropdown }}>
        <Menu.Target>
          <button
            type='button'
            className={styles.choiceButton}
            aria-label={`${chosen ? 'Change' : 'Choose'} ${node.label}`}
            disabled={disabled}
          >
            {chosen ? (
              <ChevronDown size={16} aria-hidden='true' />
            ) : (
              <Plus size={16} aria-hidden='true' />
            )}
          </button>
        </Menu.Target>
        <Menu.Dropdown>
          {options
            .filter((option) => !option.disabled)
            .map((option) => (
              <Menu.Item key={option.value} onClick={() => onChoose(option.value)}>
                {option.label}
              </Menu.Item>
            ))}
        </Menu.Dropdown>
      </Menu>
    </div>
  )
}
