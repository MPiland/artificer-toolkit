import { useEffect, useRef, useState } from 'react'
import { api as convexApi } from '@artificer-toolkit/apis/convex/api'
import type { CampaignDetailDto } from '@artificer-toolkit/schema/api/campaignCore'
import type { AuthoredSubjectKindDto } from '@artificer-toolkit/schema/api/content'
import { useMutation } from 'convex/react'
import { errorMessage } from '#app/lib/errorMessage'

export interface SharedContentTarget {
  subjectKind: AuthoredSubjectKindDto
  subjectId: string
  sharedBy: string
}

export interface ShareRowState {
  /** The change in flight, if any. A failed change leaves only the reason. */
  pending: 'SHARE' | 'UNSHARE' | null
  error: string | null
}

export const shareRowKey = ({ subjectKind, subjectId }: Omit<SharedContentTarget, 'sharedBy'>) =>
  `${subjectKind}:${subjectId}`

/**
 * Share and unshare commands for one Campaign, with the state of every row a change is in flight
 * or failed on. Rows change independently; unshares run one after another because each bumps the
 * Campaign version the next must name, and the receipt's version is known before the Campaign
 * query has re-rendered with it.
 */
export function useCampaignContentSharing(campaign: Pick<CampaignDetailDto, 'id' | 'version'>) {
  const shareContent = useMutation(convexApi.campaigns.contentShares.share)
  const unshareContent = useMutation(convexApi.campaigns.contentShares.unshare)
  const [rows, setRows] = useState<ReadonlyMap<string, ShareRowState>>(new Map())
  const campaignVersion = useRef(campaign.version)
  const receiptVersion = useRef(0)
  const unshareQueue = useRef<Promise<unknown>>(Promise.resolve())
  useEffect(() => {
    campaignVersion.current = campaign.version
  }, [campaign.version])

  function setRow(key: string, state: ShareRowState | null) {
    setRows((current) => {
      const next = new Map(current)
      if (state) next.set(key, state)
      else next.delete(key)
      return next
    })
  }

  async function run(
    target: Omit<SharedContentTarget, 'sharedBy'>,
    pending: 'SHARE' | 'UNSHARE',
    command: () => Promise<unknown>
  ) {
    const key = shareRowKey(target)
    setRow(key, { pending, error: null })
    try {
      await command()
      setRow(key, null)
    } catch (error) {
      setRow(key, {
        pending: null,
        error: error instanceof Error ? errorMessage(error) : 'The change did not save.'
      })
    }
  }

  return {
    rows,
    share: ({ subjectKind, subjectId }: Omit<SharedContentTarget, 'sharedBy'>) =>
      run({ subjectKind, subjectId }, 'SHARE', () =>
        shareContent({ campaignId: campaign.id, subjectKind, subjectId })
      ),
    unshare: (target: SharedContentTarget) =>
      run(target, 'UNSHARE', () => {
        const attempt = unshareQueue.current.then(async () => {
          const receipt = await unshareContent({
            campaignId: campaign.id,
            ...target,
            expectedCampaignVersion: Math.max(campaignVersion.current, receiptVersion.current),
            commandId: crypto.randomUUID()
          })
          receiptVersion.current = receipt.campaignVersion
        })
        unshareQueue.current = attempt.catch(() => undefined)
        return attempt
      })
  }
}
