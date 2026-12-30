import { Button, Group, Modal, Text } from '@mantine/core'
import type { StructuralChangeGuard } from './useStructuralChangeGuard'

const fields = new Intl.ListFormat('en', { type: 'conjunction' })

/** Asks before an edit clears configured values from fields it would hide. */
export function StructuralChangeConfirmationModal({ guard }: { guard: StructuralChangeGuard }) {
  return (
    <Modal
      centered
      closeOnClickOutside={false}
      opened={Boolean(guard.confirmation)}
      onClose={guard.cancel}
      title='Clear hidden values?'
    >
      <Text size='sm'>
        {`Changing ${guard.confirmation?.label ?? 'this field'} will clear ${fields.format(guard.confirmation?.clearLabels ?? [])}.`}
      </Text>
      <Group justify='flex-end' mt='md'>
        <Button type='button' variant='default' onClick={guard.cancel}>
          Cancel
        </Button>
        <Button type='button' color='red' onClick={guard.confirm}>
          Clear and continue
        </Button>
      </Group>
    </Modal>
  )
}
