import { Accordion, Alert, Badge, Button, Group, Modal, Stack, Text, Title } from '@mantine/core'
import { convexQuery } from '@convex-dev/react-query'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { api as convexApi } from '@artificer-toolkit/apis/convex/api'
import type {
  CampaignContentShareDto,
  CampaignDetailDto
} from '@artificer-toolkit/schema/api/campaignCore'
import { usePaginatedQuery } from 'convex/react'
import { errorMessage } from '#app/lib/errorMessage'
import { LoadingState } from '#app/ui/primitives/LoadingState'
import { campaignContentTypeOptions } from '../campaignContentSubmission'
import * as sharedStyles from '../campaigns.css'
import * as contentStyles from './campaignContent.css'
import { CampaignContentGroup } from './CampaignContentGroup'
import { CampaignContentLink } from './CampaignContentLink'
import { useCampaignContentSharing, shareRowKey } from './useCampaignContentSharing'
import { useOwnedCampaignContent } from './useOwnedCampaignContent'

function shareLabel(share: CampaignContentShareDto): string {
  const document = share.document
  return document &&
    typeof document === 'object' &&
    !Array.isArray(document) &&
    'label' in document &&
    typeof document.label === 'string'
    ? document.label
    : share.subjectId
}

export function CampaignContent({
  campaign,
  currentUserId
}: {
  campaign: CampaignDetailDto
  currentUserId: string
}) {
  const canShare = campaign.capabilities.shareOwnedContent
  const shareKeys = useQuery(
    convexQuery(convexApi.campaigns.contentShares.keys, { campaignId: campaign.id })
  )
  const content = usePaginatedQuery(
    convexApi.campaigns.contentShares.list,
    { campaignId: campaign.id },
    { initialNumItems: 48 }
  )
  const owned = useOwnedCampaignContent(campaign.gameSystemId, canShare)
  const sharing = useCampaignContentSharing(campaign)
  const [removal, setRemoval] = useState<{
    target: Parameters<typeof sharing.unshare>[0]
    label: string
  } | null>(null)
  const memberNames = new Map(
    campaign.memberships.map((member) => [member.userId, member.username])
  )
  const hasAttachedCharacters = campaign.memberships.some(
    (member) => member.activeCharacter || member.benchedCharacters.length > 0
  )

  /** Characters may be using the content, so removal is confirmed whenever any are attached. */
  function requestUnshare(target: Parameters<typeof sharing.unshare>[0], label: string) {
    if (hasAttachedCharacters) setRemoval({ target, label })
    else void sharing.unshare(target)
  }

  const typesWithHomebrew = campaignContentTypeOptions.filter(
    (type) => owned.itemsOf(type.value).length > 0
  )
  const ownShares = (shareKeys.data ?? []).filter((key) => key.sharedBy === currentUserId)
  const openTypes = typesWithHomebrew
    .filter((type) => ownShares.some((key) => key.subjectKind === type.value))
    .map((type) => type.value)
  const listedShares = canShare
    ? content.results.filter((item) => item.sharedBy !== currentUserId)
    : content.results
  const editable = campaign.status === 'ACTIVE'

  return (
    <section className={sharedStyles.panel} aria-labelledby='campaign-content-title'>
      <div>
        <Title order={2} id='campaign-content-title'>
          Campaign content
        </Title>
        <Text c='dimmed' size='sm'>
          {canShare
            ? 'Tick the homebrew you want this Campaign to use. Changes apply right away, and you can stop sharing at any time.'
            : 'Homebrew that members shared with this Campaign.'}
        </Text>
      </div>
      {canShare ? (
        <Stack gap='sm'>
          <Title order={3} size='h4'>
            Your homebrew
          </Title>
          {shareKeys.isError || owned.isError ? (
            <Alert color='red'>
              {shareKeys.error
                ? errorMessage(shareKeys.error)
                : 'Your homebrew could not be loaded.'}
            </Alert>
          ) : shareKeys.isPending || owned.isPending ? (
            <LoadingState label='Loading your homebrew' variant='rows' />
          ) : typesWithHomebrew.length === 0 ? (
            <Stack gap='xs'>
              <Text c='dimmed'>
                You have no homebrew for this Game System yet. Create some, then share it here.
              </Text>
              <div className={contentStyles.createLinks}>
                {campaignContentTypeOptions.map((type) => (
                  <Link key={type.value} to={type.createTo}>
                    New {type.label.toLowerCase()}
                  </Link>
                ))}
              </div>
            </Stack>
          ) : (
            <Accordion defaultValue={openTypes} multiple variant='separated'>
              {typesWithHomebrew.map((type) => (
                <CampaignContentGroup
                  items={owned.itemsOf(type.value)}
                  key={type.value}
                  label={type.label}
                  onChange={(target, shared, itemLabel) =>
                    shared ? void sharing.share(target) : requestUnshare(target, itemLabel)
                  }
                  ownerUserId={currentUserId}
                  rows={sharing.rows}
                  sharedIds={
                    new Set(
                      ownShares
                        .filter((key) => key.subjectKind === type.value)
                        .map((key) => key.subjectId)
                    )
                  }
                  subjectKind={type.value}
                />
              ))}
            </Accordion>
          )}
        </Stack>
      ) : null}
      <Stack gap='sm'>
        <Title order={3} size='h4'>
          {canShare ? 'Shared by others' : 'Shared with this Campaign'}
        </Title>
        {content.status === 'LoadingFirstPage' ? (
          <LoadingState label='Loading Campaign content' variant='rows' />
        ) : null}
        {content.status === 'Exhausted' && listedShares.length === 0 ? (
          <Text c='dimmed'>
            {canShare
              ? 'No one else has shared homebrew with this Campaign.'
              : 'No homebrew is shared with this Campaign.'}
          </Text>
        ) : null}
        {listedShares.map((item) => {
          const row = sharing.rows.get(shareRowKey(item))
          const label = shareLabel(item)
          return (
            <div className={sharedStyles.memberRow} key={shareRowKey(item)}>
              <div>
                <Group gap='xs'>
                  <CampaignContentLink campaignId={campaign.id} label={label} share={item} />
                  <Badge color='green'>Shared</Badge>
                </Group>
                <Text c='dimmed' size='sm'>
                  {
                    campaignContentTypeOptions.find((type) => type.value === item.subjectKind)
                      ?.label
                  }{' '}
                  · shared by {memberNames.get(item.sharedBy) ?? 'a former member'}
                </Text>
                {row?.error ? (
                  <Text c='red' role='alert' size='sm'>
                    {row.error}
                  </Text>
                ) : null}
              </div>
              {editable &&
              (campaign.capabilities.manageSharedContent || item.sharedBy === currentUserId) ? (
                <Button
                  color='red'
                  loading={row?.pending === 'UNSHARE'}
                  variant='subtle'
                  onClick={() => requestUnshare(item, label)}
                >
                  Remove share
                </Button>
              ) : null}
            </div>
          )
        })}
        {content.status === 'CanLoadMore' ? (
          <Button variant='subtle' onClick={() => content.loadMore(48)}>
            Load more content
          </Button>
        ) : null}
        {content.status === 'LoadingMore' ? (
          <LoadingState label='Loading more Campaign content' variant='footer' />
        ) : null}
      </Stack>
      <Modal
        centered
        onClose={() => setRemoval(null)}
        opened={removal !== null}
        title={`Stop sharing ${removal?.label ?? ''}?`}
      >
        <Stack gap='sm'>
          <Text size='sm'>
            Characters in this Campaign that use it lose access. Their sheets update shortly after,
            and anything built on it needs repair in the Builder. Equipment they already hold keeps
            its rules.
          </Text>
          <Text size='sm'>
            Content shared here that depends on it, such as a subclass of a shared Class, stops
            being shared too.
          </Text>
          <Group justify='flex-end'>
            <Button variant='default' onClick={() => setRemoval(null)}>
              Keep sharing
            </Button>
            <Button
              color='red'
              onClick={() => {
                if (removal) void sharing.unshare(removal.target)
                setRemoval(null)
              }}
            >
              Stop sharing
            </Button>
          </Group>
        </Stack>
      </Modal>
    </section>
  )
}
