import { Alert, Button, Group, Stack } from '@mantine/core'

/** A draft-only record with blank fields has nothing to present yet: resume it or delete it. */
export function UnfinishedDraftState({
  domainLabel,
  isDeleting,
  onDelete,
  onResume
}: {
  domainLabel: string
  isDeleting: boolean
  onDelete: () => void
  onResume: () => void
}) {
  return (
    <Stack>
      <Alert color='yellow'>
        {`This ${domainLabel.toLowerCase()} draft isn't finished yet, so there is nothing to show. Resume it to complete it.`}
      </Alert>
      <Group>
        <Button onClick={onResume}>Resume draft</Button>
        <Button color='red' loading={isDeleting} variant='light' onClick={onDelete}>
          Delete
        </Button>
      </Group>
    </Stack>
  )
}
