import { useState } from 'react'
import { Box, Loader, Stack, Text } from '@mantine/core'
import { useAuthoringResolution } from '../layout/AuthoringFormContext'
import type { AuthoredForm } from '../layout/useAuthoredFormInstance'
import { AuthoringResolutionAlert } from '../rendering/AuthoringResolutionAlert'
import { AuthoringCanvas } from './AuthoringCanvas'
import { readOpenCanvasKeys } from './canvasCarry'

/** The canvas inside the authoring layout, drawn from the model the layout's form resolves. */
export function AuthoringCanvasWorkspace({
  form,
  rootKindLabel,
  systemId
}: {
  form: AuthoredForm
  rootKindLabel: string
  systemId: string
}) {
  const { error, isRetrying, model, refetch } = useAuthoringResolution()
  // Read while the canvas a first save leaves is still up, which may be before the model is here.
  const [openAtFirst] = useState(readOpenCanvasKeys)

  // The values are kept while the tools are asked for again; a canvas already drawn stays in use.
  const alert = error ? (
    <Box p='md'>
      <AuthoringResolutionAlert isRetrying={isRetrying} onRetry={() => void refetch()} />
    </Box>
  ) : null

  if (!model)
    return (
      alert ?? (
        <Stack align='center' gap='xs' h='100%' justify='center' role='status'>
          <Loader size='sm' />
          <Text c='dimmed' size='sm'>
            Loading authoring tools…
          </Text>
        </Stack>
      )
    )

  return (
    <>
      {alert}
      <AuthoringCanvas
        form={form}
        model={model}
        openAtFirst={openAtFirst}
        rootKindLabel={rootKindLabel}
        systemId={systemId}
      />
    </>
  )
}
