import { useState } from 'react'
import { Loader, Stack, Text } from '@mantine/core'
import { useAuthoringResolution } from '../layout/AuthoringFormContext'
import type { AuthoredForm } from '../layout/useAuthoredFormInstance'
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
  const { model } = useAuthoringResolution()
  // Read while the canvas a first save leaves is still up, which may be before the model is here.
  const [openAtFirst] = useState(readOpenCanvasKeys)

  if (!model)
    return (
      <Stack align='center' gap='xs' h='100%' justify='center' role='status'>
        <Loader size='sm' />
        <Text c='dimmed' size='sm'>
          Loading authoring tools…
        </Text>
      </Stack>
    )

  return (
    <AuthoringCanvas
      form={form}
      model={model}
      openAtFirst={openAtFirst}
      rootKindLabel={rootKindLabel}
      systemId={systemId}
    />
  )
}
