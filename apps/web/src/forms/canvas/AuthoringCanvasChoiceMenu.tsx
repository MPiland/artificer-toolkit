import { Menu } from '@mantine/core'
import { ChevronDown, Plus } from 'lucide-react'
import * as selectStyles from '#ui/primitives/Select/Select.css'
import type { CanvasField } from './authoringCanvasModel'
import * as styles from './AuthoringCanvas.css'

/** A row's control for a choice that opens its own node: what the node map offers. */
export function AuthoringCanvasChoiceMenu({
  disabled,
  field,
  onChoose
}: {
  disabled: boolean
  field: CanvasField
  onChoose: (value: string | number) => void
}) {
  const { node, value } = field
  const options = 'options' in node ? node.options : []
  const chosen = options.find((option) => option.value === value)

  return (
    <Menu position='right-start' withinPortal classNames={{ dropdown: selectStyles.dropdown }}>
      <Menu.Target>
        <button
          type='button'
          className={styles.addButton}
          data-quiet={chosen ? true : undefined}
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
  )
}
