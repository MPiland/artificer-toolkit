import { Alert, Button, Text } from '@mantine/core'

/** Says the authoring tools did not load, over values that are still there, with a way to retry. */
export function AuthoringResolutionAlert({
  isRetrying,
  onRetry
}: {
  isRetrying: boolean
  onRetry: () => void
}) {
  return (
    <Alert color='red' title='Could not load authoring tools'>
      <Text size='sm'>Your current form values are still here. Retry to continue.</Text>
      <Button mt='sm' type='button' variant='default' loading={isRetrying} onClick={onRetry}>
        Retry
      </Button>
    </Alert>
  )
}
