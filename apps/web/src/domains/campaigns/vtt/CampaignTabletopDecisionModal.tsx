import { Modal, VisuallyHidden } from '@mantine/core'
import { useState, type ReactNode } from 'react'
import * as styles from './CampaignTabletopDecisionModal.css'
import { useEscapeOwner } from './useEscapeOwner'

/**
 * A compact centred dialog over the map. Closing it only sets its decision aside. Its content names
 * what takes the first focus (`data-autofocus`), which is never an answer.
 */
export function CampaignTabletopDecisionModal({
  children,
  opened,
  typing = false,
  onClose
}: {
  children: ReactNode
  opened: boolean
  /** The person is typing elsewhere, so the focus stays there. */
  typing?: boolean
  onClose: () => void
}) {
  const [dialog, setDialog] = useState<HTMLDivElement | null>(null)
  useEscapeOwner(dialog, onClose)
  return (
    <Modal.Root
      centered
      // What was typed or picked is still there when the decision is opened again.
      keepMounted
      opened={opened}
      padding='md'
      returnFocus={false}
      size='22rem'
      trapFocus={!typing}
      zIndex={410}
      onClose={onClose}
    >
      <Modal.Overlay backgroundOpacity={0.3} />
      <Modal.Content className={styles.content} ref={setDialog}>
        <Modal.Body>
          <VisuallyHidden>
            <Modal.Title>Pending decision</Modal.Title>
          </VisuallyHidden>
          {children}
        </Modal.Body>
      </Modal.Content>
    </Modal.Root>
  )
}
