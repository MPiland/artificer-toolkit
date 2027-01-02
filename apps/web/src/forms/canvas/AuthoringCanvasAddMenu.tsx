import { useContext, useEffect, useId, useRef, useState, type ComponentPropsWithRef } from 'react'
import { useQueries } from '@tanstack/react-query'
import { Combobox, Drawer, Loader, Tooltip, useCombobox, VisuallyHidden } from '@mantine/core'
import { ClipboardPaste, Plus } from 'lucide-react'
import { expandNodeRuntimeResponse } from '@artificer-toolkit/schema/api/nodeRuntimeTransport'
import { getNodeRuntimeResolve } from '#app/data/nodeRuntime/queries'
import * as selectStyles from '#ui/primitives/Select/Select.css'
import { AddRowButton } from '../rendering/AddRowButton'
import { isRecord } from '../utils/valueGuards'
import { findScopeNode, type CanvasShapes, type CanvasSlot } from './authoringCanvasModel'
import { CanvasOpenMenu } from './canvasOpenMenu'
import { getCanvasPartIcon } from './canvasPartIcons'
import { createDefaultCanvasPart, withoutIds } from './createCanvasPart'
import * as styles from './AuthoringCanvas.css'

type AuthoringCanvasAddMenuProps = {
  disabled: boolean
  /** Why nothing more can be added here; the + then only says so. */
  fullReason?: string
  /** Names what the button does, such as "Add to On Hit". */
  label: string
  /** Names this list among the canvas's lists: the one that is open is told by it. */
  menuKey: string
  onAdd: (slot: CanvasSlot, kind?: string) => void
  onPaste: (slot: CanvasSlot) => void
  onShape?: (shape: Record<string, string>) => void
  /** The copied entry, given when these slots read entries by its node map. */
  paste?: { title: string; kind?: string }
  /**
   * What the list calls an entry, given where the + adds another row to the rows over it on the same
   * box. It is then the list's own last row, in place of the round + on the box's border.
   */
  rowItem?: string
  /** Shown beside that row's +, given where other rows follow it on the box. */
  rowName?: string
  shapes?: CanvasShapes
  /** Given on a phone, where the list opens as a sheet from the bottom under this title. */
  sheetTitle?: string
  slots: readonly CanvasSlot[]
  systemId: string
}

/** The + on a row: a searchable list of only what the node map lets the row hold. */
export function AuthoringCanvasAddMenu({
  disabled,
  fullReason,
  label,
  menuKey,
  onAdd,
  onPaste,
  onShape,
  paste,
  rowItem,
  rowName,
  shapes,
  sheetTitle,
  slots,
  systemId
}: AuthoringCanvasAddMenuProps) {
  const { openKey, setOpenKey } = useContext(CanvasOpenMenu)
  const opened = openKey === menuKey
  const onOpenedChange = (next: boolean) => setOpenKey(next ? menuKey : undefined)
  const combobox = useCombobox({ opened, onOpenedChange })
  /** The + that opened the menu. Closing takes the search box away, so the focus goes back to it. */
  const opener = useRef<HTMLButtonElement>(null)
  const wasOpened = useRef(false)
  useEffect(() => {
    if (wasOpened.current && !opened && document.activeElement === document.body) {
      opener.current?.focus()
    }
    wasOpened.current = opened
  }, [opened])
  const trigger = ({ children, ...button }: ComponentPropsWithRef<'button'>) =>
    rowItem === undefined ? (
      <button
        type='button'
        className={`${styles.addButton} nopan`}
        aria-label={label}
        data-add-menu
        disabled={disabled}
        {...button}
      >
        <Plus size={16} aria-hidden='true' />
        {children}
      </button>
    ) : (
      <AddRowButton item={rowItem} className='nopan' data-add-menu disabled={disabled} {...button}>
        {rowName}
        {children}
      </AddRowButton>
    )
  const reasonId = useId()
  // Still focusable, so that the reason can be read and heard.
  if (fullReason) {
    return (
      <Tooltip label={fullReason} multiline w={240}>
        {trigger({
          disabled: false,
          'aria-disabled': 'true',
          'aria-describedby': reasonId,
          children: <VisuallyHidden id={reasonId}>{fullReason}</VisuallyHidden>
        })}
      </Tooltip>
    )
  }
  // An entry with no kinds leaves nothing to choose, so the + adds it.
  const [only, ...others] = slots
  if (!shapes && !paste && only && !others.length && only.group.authoring.apart) {
    return trigger({ onClick: () => onAdd(only) })
  }

  const submit = (value: string) => {
    const picked: unknown = JSON.parse(value)
    if (!isRecord(picked)) return
    const { fieldName, shape } = picked
    const kind = typeof picked.kind === 'string' ? picked.kind : undefined
    const slot = slots.find((candidate) => candidate.fieldName === fieldName)
    onOpenedChange(false)
    if (slot && picked.paste === true) onPaste(slot)
    else if (slot) onAdd(slot, kind)
    if (shapes && typeof shape === 'string') onShape?.({ [shapes.path]: shape })
  }
  const options = opened ? (
    <AddMenuOptions label={label} paste={paste} shapes={shapes} slots={slots} systemId={systemId} />
  ) : null

  if (sheetTitle !== undefined) {
    return (
      <>
        {/* The sheet leaves an empty element where it is written. Before the +, that element lies
            beside the row's stretching text, and the + stays in one column with the carets. */}
        <Drawer
          position='bottom'
          size='min(85dvh, 44rem)'
          opened={opened}
          onClose={() => onOpenedChange(false)}
          closeButtonProps={{ 'aria-label': 'Close', size: 44 }}
          classNames={{ body: styles.addSheet }}
          title={sheetTitle}
        >
          <Combobox
            store={combobox}
            classNames={{ option: selectStyles.option }}
            onOptionSubmit={submit}
          >
            {options}
          </Combobox>
        </Drawer>
        {trigger({
          'aria-haspopup': 'dialog',
          'aria-expanded': opened,
          onClick: () => onOpenedChange(true)
        })}
      </>
    )
  }

  return (
    <Combobox
      store={combobox}
      position='right-start'
      width={300}
      offset={12}
      withinPortal
      classNames={{ dropdown: selectStyles.dropdown, option: selectStyles.option }}
      onOptionSubmit={submit}
    >
      <Combobox.Target withAriaAttributes={false}>
        {trigger({
          'aria-haspopup': 'listbox',
          'aria-expanded': opened,
          ref: opener,
          onClick: () => onOpenedChange(!opened)
        })}
      </Combobox.Target>
      <Combobox.Dropdown>{options}</Combobox.Dropdown>
    </Combobox>
  )
}

function AddMenuOptions({
  label: menuLabel,
  paste,
  shapes,
  slots,
  systemId
}: Pick<AuthoringCanvasAddMenuProps, 'label' | 'paste' | 'shapes' | 'slots' | 'systemId'>) {
  const [search, setSearch] = useState('')
  // Without its ids, so that a list opened again reads the answer it was given before.
  const [requests] = useState(() =>
    slots.map((slot) => ({
      slot,
      input: {
        mapId: slot.group.childMapId,
        systemId,
        values: withoutIds(createDefaultCanvasPart(slot, 0)),
        parentValues: slot.context.parentValues,
        ancestors: slot.context.ancestors ? [...slot.context.ancestors] : undefined
      }
    }))
  )
  const results = useQueries({
    queries: requests.map(({ input }) => ({
      ...getNodeRuntimeResolve(input),
      select: expandNodeRuntimeResponse
    }))
  })
  const terms = search.trim().toLocaleLowerCase()
  const groups = requests.flatMap(({ slot }, index) => {
    const kindPath = slot.group.authoring.part?.kindPath
    const model = results[index]?.data
    const kindNode = kindPath && model && findScopeNode(model, kindPath)
    const parts =
      kindNode && 'options' in kindNode
        ? kindNode.options
            .filter((option) => !option.disabled)
            .map(({ description, label, value }) => ({ description, label, kind: value }))
        : kindPath
          ? []
          : [{ label: slot.label, description: slot.group.description, kind: undefined }]
    // Only a list that still offers the copied kind takes the copy.
    const takesCopy = Boolean(paste) && parts.some((part) => part.kind === paste?.kind)
    const usual = slot.group.authoring.part?.usualKinds?.[slot.ownerMapId] ?? []
    const rank = (kind?: string) => {
      const index = kind === undefined ? -1 : usual.indexOf(kind)
      return index < 0 ? usual.length : index
    }
    const matches = parts
      .filter((part) =>
        `${part.label} ${part.description ?? ''}`.toLocaleLowerCase().includes(terms)
      )
      .sort((first, second) => rank(first.kind) - rank(second.kind))
    // Where the rest start, when the list has both.
    const firstOther = matches.findIndex((part) => rank(part.kind) === usual.length)
    const pastes = takesCopy && `paste ${paste?.title}`.toLocaleLowerCase().includes(terms)
    return matches.length || pastes ? [{ slot, parts: matches, firstOther, pastes }] : []
  })
  const otherShapes =
    shapes?.options.filter((option) =>
      `${option.label} ${option.description ?? ''}`.toLocaleLowerCase().includes(terms)
    ) ?? []

  return (
    <>
      <Combobox.Search
        autoFocus
        value={search}
        onChange={(event) => setSearch(event.currentTarget.value)}
        placeholder='Search parts'
        aria-label={`Search parts: ${menuLabel}`}
      />
      <Combobox.Options className={styles.menuOptions}>
        {groups.map(({ firstOther, parts, pastes, slot }) => (
          <Combobox.Group key={slot.fieldName} label={slot.label}>
            {pastes ? (
              <Combobox.Option value={JSON.stringify({ fieldName: slot.fieldName, paste: true })}>
                <span className={styles.menuOption}>
                  <ClipboardPaste size={16} className={styles.partIcon} aria-hidden='true' />
                  <span>
                    Paste {paste?.title}
                    <span className={styles.menuDescription}>A copy of what you copied.</span>
                  </span>
                </span>
              </Combobox.Option>
            ) : null}
            {parts.map(({ description, kind, label }, index) => {
              const { Icon, tone } = getCanvasPartIcon(kind)
              return (
                <Combobox.Option
                  key={kind ?? slot.fieldName}
                  value={JSON.stringify({ fieldName: slot.fieldName, kind })}
                  className={index > 0 && index === firstOther ? styles.menuOtherStart : undefined}
                >
                  <span className={styles.menuOption}>
                    <Icon
                      size={16}
                      className={styles.partIcon}
                      data-tone={tone}
                      aria-hidden='true'
                    />
                    <span>
                      {label}
                      {description ? (
                        <span className={styles.menuDescription}>{description}</span>
                      ) : null}
                    </span>
                  </span>
                </Combobox.Option>
              )
            })}
          </Combobox.Group>
        ))}
        {shapes && otherShapes.length ? (
          <Combobox.Group label={shapes.label}>
            {otherShapes.map(({ description, label, value }) => (
              <Combobox.Option key={value} value={JSON.stringify({ shape: value })}>
                <span>
                  {label}
                  {description ? (
                    <span className={styles.menuDescription}>{description}</span>
                  ) : null}
                </span>
              </Combobox.Option>
            ))}
          </Combobox.Group>
        ) : null}
        {groups.length || otherShapes.length ? null : (
          <Combobox.Empty>
            {results.some((result) => result.isPending) ? (
              <Loader size='sm' aria-label='Loading parts' />
            ) : results.some((result) => result.isError) ? (
              'The parts could not be loaded. Close this list and try again.'
            ) : (
              `No part matches “${search}”.`
            )}
          </Combobox.Empty>
        )}
      </Combobox.Options>
    </>
  )
}
