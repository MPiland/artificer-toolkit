import { errorMessage } from '#app/lib/errorMessage'
import { LoadingState } from '#app/ui/primitives/LoadingState'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { useMutation as useConvexMutation } from 'convex/react'
import { api as convexApi } from '@artificer-toolkit/apis/convex/api'
import type { z } from 'zod'
import type { leaveCampaignInputSchema } from '@artificer-toolkit/schema/api/campaignCore'
import { removeCampaignQueries } from '#app/data/campaigns/queries'

/**
 * Leaves the Campaign from a page that holds no Campaign subscriptions: the rest of the Campaign
 * subtree is unmounted and its cached queries dropped before the mutation commits, so the
 * departure does not rerun each of them (D216).
 */
export function CampaignLeave({
  input,
  onFailed
}: {
  input: z.infer<typeof leaveCampaignInputSchema>
  onFailed: (message: string) => void
}) {
  const queryClient = useQueryClient()
  const leave = useConvexMutation(convexApi.campaigns.membershipDeparture.leave)
  const { mutate } = useMutation({
    retry: 1,
    mutationFn: () => leave(input),
    onSuccess: () => window.location.assign('/campaigns'),
    onError: (error) => onFailed(errorMessage(error))
  })

  const started = useRef(false)

  useEffect(() => {
    // StrictMode reruns effects on the same instance; one mount sends one departure.
    if (started.current) return
    started.current = true
    removeCampaignQueries(queryClient, input.campaignId)
    mutate()
  }, [input.campaignId, mutate, queryClient])

  return <LoadingState label='Leaving Campaign' />
}
