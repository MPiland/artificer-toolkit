import { Button, Stack, Text } from '@mantine/core'
import { LoadingState } from '#app/ui/primitives/LoadingState'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useMutation as useConvexMutation } from 'convex/react'
import { api } from '@artificer-toolkit/apis/convex/api'
import { notificationPreferencesQuery } from '#app/data/notifications'
import { useNotificationAvailability } from './notificationContext'
import { NotificationPreferencesView } from './NotificationPreferencesView'
import { readNotificationChannels, type ChannelPreferences } from './notificationPreferencesModel'
import * as styles from './notifications.css'

export function NotificationPreferences() {
  const availability = useNotificationAvailability()

  if (availability === 'loading') {
    return <LoadingState label='Loading notification preferences' />
  }
  if (availability === 'error') {
    return <Text c='red'>Could not load notification preferences.</Text>
  }

  return <ConnectedNotificationPreferences />
}

function ConnectedNotificationPreferences() {
  const queryClient = useQueryClient()
  const preferencesKey = notificationPreferencesQuery.queryKey
  const preferences = useQuery(notificationPreferencesQuery)
  const savePreferences = useConvexMutation(api.notifications.updatePreferences)
  const updatePreferences = useMutation({
    mutationFn: (input: { category: 'SOCIAL' | 'CAMPAIGN'; channels: ChannelPreferences }) =>
      savePreferences({ category: input.category, ...input.channels })
  })
  const [isRetrying, setIsRetrying] = useState(false)
  const [optimistic, setOptimistic] = useState<
    Partial<Record<'SOCIAL' | 'CAMPAIGN', ChannelPreferences>>
  >({})
  const [errors, setErrors] = useState<Partial<Record<'SOCIAL' | 'CAMPAIGN', string>>>({})

  async function update(category: 'SOCIAL' | 'CAMPAIGN', next: ChannelPreferences) {
    setErrors((current) => ({ ...current, [category]: undefined }))
    setOptimistic((current) => ({ ...current, [category]: next }))
    try {
      const saved = await updatePreferences.mutateAsync({ category, channels: next })
      queryClient.setQueryData(preferencesKey, saved)
    } catch {
      setErrors((current) => ({
        ...current,
        [category]: 'Notification preferences could not be saved.'
      }))
    } finally {
      setOptimistic((current) => ({ ...current, [category]: undefined }))
    }
  }

  async function retryLoad() {
    setIsRetrying(true)
    try {
      await preferences.refetch()
    } finally {
      setIsRetrying(false)
    }
  }

  if (preferences.isLoading && !preferences.data) {
    return <LoadingState label='Loading notification preferences' />
  }
  if (preferences.isError && !preferences.data) {
    return (
      <Stack align='flex-start' gap='xs'>
        <Text c='red' role='alert'>
          Could not load notification preferences.
        </Text>
        <Button
          loading={isRetrying}
          size='compact-sm'
          variant='subtle'
          onClick={() => void retryLoad()}
        >
          Retry
        </Button>
      </Stack>
    )
  }

  return (
    <Stack gap='lg'>
      <NotificationPreferencesView
        channels={optimistic.SOCIAL ?? readNotificationChannels(preferences.data, 'SOCIAL')}
        error={errors.SOCIAL}
        isSaving={updatePreferences.isPending}
        label='Social Hub'
        onChange={(next) => void update('SOCIAL', next)}
      />
      <NotificationPreferencesView
        channels={optimistic.CAMPAIGN ?? readNotificationChannels(preferences.data, 'CAMPAIGN')}
        error={errors.CAMPAIGN}
        isSaving={updatePreferences.isPending}
        label='Campaign'
        onChange={(next) => void update('CAMPAIGN', next)}
      />
      <span aria-live='polite' className={styles.visuallyHidden}>
        {errors.SOCIAL ?? errors.CAMPAIGN}
      </span>
    </Stack>
  )
}
