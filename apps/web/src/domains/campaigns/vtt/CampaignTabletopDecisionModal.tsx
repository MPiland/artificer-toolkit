import { Modal, VisuallyHidden } from '@mantine/core'
import type { ReactNode } from 'react'

/** A compact centred dialog over the map. Closing it only sets its decision aside. */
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
  return (
    <Modal.Root
      centered
      opened={opened}
      padding='md'
      returnFocus={false}
      size='22rem'
      trapFocus={!typing}
      zIndex={410}
      onClose={onClose}
    >
      <Modal.Overlay backgroundOpacity={0.3} />
      <Modal.Content>
        <Modal.Body>
          <VisuallyHidden>
            <Modal.Title>Pending decision</Modal.Title>
          </VisuallyHidden>
          {/* The dialog takes the first focus, not an answer, so a key meant for the table answers nothing. */}
          <div data-autofocus style={{ outline: 'none' }} tabIndex={-1}>
            {children}
          </div>
        </Modal.Body>
      </Modal.Content>
    </Modal.Root>
  )
}
