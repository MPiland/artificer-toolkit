import { errorMessage } from '#app/lib/errorMessage'
import { findOption } from '../../forms/utils/valueGuards'
import { Alert, Button, Tabs, Text, Title } from '@mantine/core'
import { LoadingState } from '#app/ui/primitives/LoadingState'
import { notifications } from '@mantine/notifications'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CatchBoundary, useNavigate } from '@tanstack/react-router'
import { convexQuery } from '@convex-dev/react-query'
import { useMutation as useConvexMutation, usePaginatedQuery } from 'convex/react'
import { api as convexApi } from '@artificer-toolkit/apis/convex/api'
import type { SocialListingDto } from '@artificer-toolkit/schema/api/socialHub'
import { type ComponentProps, type SubmitEvent, useState } from 'react'
import { useSystemList } from '#app/data/systems/useSystemList'
import { SocialInviteDialog } from './components/SocialInviteDialog'
import { listingInvite } from './socialInviteModel'
import { SocialListingApplications } from './components/listing-editor/SocialListingApplications'
import { SocialListingInvitations } from './components/listing-editor/SocialListingInvitations'
import { SocialListingBasicsSection } from './components/listing-editor/SocialListingBasicsSection'
import { SocialListingExpectationsSection } from './components/listing-editor/SocialListingExpectationsSection'
import { SocialListingScheduleSection } from './components/listing-editor/SocialListingScheduleSection'
import { SocialListingStatusNotice } from './components/listing-editor/SocialListingStatusNotice'
import {
  createEmptySocialListingDraft,
  socialListingDraftToFields,
  socialListingToDraft,
  type SocialListingDraft
} from './socialFormModel'
import {
  socialListingManagementSectionLabels,
  socialListingManagementSections,
  type SocialListingManagementSection
} from './socialModels'
import * as styles from './SocialListingFormPage.css'

export function SocialListingFormPage(props: ComponentProps<typeof SocialListingEditor>) {
  const listingPublicId = props.listingPublicId?.toLowerCase()
  return (
    <CatchBoundary getResetKey={() => listingPublicId ?? 'new'} errorComponent={ListingEditorError}>
      <SocialListingEditor
        {...props}
        listingPublicId={listingPublicId}
        key={listingPublicId ?? 'new'}
      />
    </CatchBoundary>
  )
}

function ListingEditorError() {
  return <Alert color='red'>The listing editor is unavailable.</Alert>
}

function SocialListingEditor({
  initialAudience,
  initialCampaignId = '',
  invitePublicId,
  listingPublicId,
  section = 'listing',
  onSectionChange
}: {
  /** A new listing's audience, chosen on Campaign create; omitted keeps the private default. */
  initialAudience?: SocialListingDraft['audience']
  /** A new listing's Campaign, preselected by Post to Social Hub. */
  initialCampaignId?: string
  invitePublicId?: string
  listingPublicId?: string
  section?: SocialListingManagementSection
  onSectionChange?: (section: SocialListingManagementSection) => void
}) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const campaigns = usePaginatedQuery(
    convexApi.campaigns.queries.list,
    section === 'listing' && !listingPublicId ? {} : 'skip',
    { initialNumItems: 8 }
  )
  const systems = useSystemList(section === 'listing')
  const listingQuery = convexQuery(
    convexApi.social.listings.getOwned,
    listingPublicId ? { listingPublicId } : 'skip'
  )
  const listing = useQuery(listingQuery)
  const createListing = useConvexMutation(convexApi.social.listingDrafts.create)
  const updateListing = useConvexMutation(convexApi.social.listings.update)
  const openListing = useConvexMutation(convexApi.social.listings.open)
  const closeListing = useConvexMutation(convexApi.social.listings.close)
  const removeListing = useConvexMutation(convexApi.social.listingDrafts.remove)
  const [campaignId, setCampaignId] = useState(initialCampaignId)
  const [draft, setDraft] = useState<SocialListingDraft>(() => ({
    ...createEmptySocialListingDraft(),
    ...(initialAudience && { audience: initialAudience })
  }))
  const [savedListing, setSavedListing] = useState<SocialListingDto>()

  if (listing.data && savedListing?.listingPublicId !== listing.data.listingPublicId) {
    setDraft(socialListingToDraft(listing.data))
    setSavedListing(listing.data)
  }

  function persistDraft() {
    const fields = socialListingDraftToFields(draft)
    if (savedListing) {
      return updateListing({
        input: {
          ...fields,
          listingPublicId: savedListing.listingPublicId,
          expectedVersion: savedListing.version
        }
      })
    }
    if (listingPublicId) throw new Error('Wait for the listing to load.')
    if (!campaignId) throw new Error('Choose a Campaign for this listing.')
    return createListing({ input: { ...fields, campaignId } })
  }
  function rememberSaved(result: SocialListingDto) {
    queryClient.setQueryData(
      convexQuery(convexApi.social.listings.getOwned, { listingPublicId: result.listingPublicId })
        .queryKey,
      result
    )
    setDraft(socialListingToDraft(result))
    setSavedListing(result)
  }
  function showCreatedListing(result: SocialListingDto) {
    if (!listingPublicId) {
      void navigate({
        params: { listingPublicId: result.listingPublicId },
        replace: true,
        search: { section: 'listing' },
        to: '/social/hosting/$listingPublicId/edit'
      })
    }
  }

  const save = useMutation({
    mutationFn: persistDraft,
    onSuccess: (result) => {
      rememberSaved(result)
      notifications.show({ color: 'green', message: 'Listing saved.' })
      showCreatedListing(result)
    }
  })
  const saveAndOpen = useMutation({
    mutationFn: async () => {
      const saved = await persistDraft()
      rememberSaved(saved)
      return openListing({
        listingPublicId: saved.listingPublicId,
        expectedVersion: saved.version
      })
    },
    onSuccess: (result) => {
      rememberSaved(result)
      notifications.show({ color: 'green', message: 'Listing open.' })
      showCreatedListing(result)
    }
  })
  const changeStatus = useMutation({
    mutationFn: (action: 'open' | 'close') => {
      if (!savedListing) throw new Error('Save the listing first.')
      const input = {
        listingPublicId: savedListing.listingPublicId,
        expectedVersion: savedListing.version
      }
      return action === 'open' ? openListing(input) : closeListing(input)
    },
    onSuccess: (result) => {
      queryClient.setQueryData(
        convexQuery(convexApi.social.listings.getOwned, { listingPublicId: result.listingPublicId })
          .queryKey,
        result
      )
      setSavedListing(result)
      notifications.show({ color: 'green', message: `Listing ${result.status.toLowerCase()}.` })
    }
  })
  const deleteDraft = useMutation({
    mutationFn: async () => {
      if (!savedListing) throw new Error('Save the listing first.')
      await removeListing({
        listingPublicId: savedListing.listingPublicId,
        expectedVersion: savedListing.version
      })
    },
    onSuccess: () => {
      void navigate({ to: '/social', search: { view: 'hosting' } })
    }
  })

  if (listingPublicId && listing.isPending) {
    return <LoadingState label='Loading listing editor' />
  }
  if (listing.isError || (section === 'listing' && systems.isError)) {
    return <Alert color='red'>The listing editor is unavailable.</Alert>
  }

  const ownedCampaigns = campaigns.results.filter(
    (campaign) => campaign.capabilities.manageActiveCampaign
  )
  const selectedCampaign = listing.data
    ? {
        name: listing.data.title,
        format: listing.data.format,
        toneTags: listing.data.toneTags,
        contentMaturity: listing.data.contentMaturity
      }
    : (ownedCampaigns.find((campaign) => campaign.id === campaignId) ?? null)
  const status = listing.data?.status ?? 'DRAFT'
  const busy = changeStatus.isPending || deleteDraft.isPending || saveAndOpen.isPending

  return (
    <section className={styles.page} aria-labelledby='social-listing-editor-title'>
      <header className={styles.header}>
        <div className={styles.headerCopy}>
          <Title id='social-listing-editor-title' order={1}>
            {listing.data ? `Manage ${listing.data.title}` : 'Create a Social listing'}
          </Title>
          <Text c='dimmed'>
            {section === 'applications'
              ? 'Review applicants for this listing.'
              : section === 'invitations'
                ? 'Track invitations sent for this listing.'
                : 'Listings describe a free table. Campaign details stay private until admission.'}
          </Text>
        </div>
        <div className={styles.headerActions}>
          <Button
            variant='subtle'
            onClick={() => navigate({ to: '/social', search: { view: 'hosting' } })}
          >
            Back to hosting
          </Button>
          {listing.data ? <SocialInviteDialog {...listingInvite(listing.data)} size='md' /> : null}
        </div>
      </header>

      {listing.data && onSectionChange ? (
        <Tabs
          className={styles.managementTabs}
          value={section}
          onChange={(value) => {
            const nextSection = findOption(socialListingManagementSections, value)
            if (nextSection) onSectionChange(nextSection)
          }}
        >
          <Tabs.List aria-label='Listing management views'>
            {socialListingManagementSections.map((managementSection) => (
              <Tabs.Tab
                className={styles.managementTab}
                key={managementSection}
                value={managementSection}
              >
                {socialListingManagementSectionLabels[managementSection]}
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs>
      ) : null}

      {section === 'listing' ? (
        <form
          className={styles.form}
          onSubmit={(event: SubmitEvent) => {
            event.preventDefault()
            save.mutate()
          }}
        >
          <SocialListingStatusNotice status={status} />
          <SocialListingBasicsSection
            campaignId={campaignId}
            campaignsLoading={campaigns.status === 'LoadingFirstPage'}
            draft={draft}
            isExisting={Boolean(listing.data)}
            ownedCampaigns={ownedCampaigns}
            projectedCampaign={selectedCampaign}
            setCampaignId={setCampaignId}
            setDraft={setDraft}
            systems={systems.data ?? []}
          />
          {!listingPublicId && campaigns.status === 'CanLoadMore' ? (
            <Button variant='subtle' type='button' onClick={() => campaigns.loadMore(8)}>
              Load more Campaigns
            </Button>
          ) : null}
          {!listingPublicId &&
          (campaigns.status === 'LoadingFirstPage' || campaigns.status === 'LoadingMore') ? (
            <LoadingState label='Loading Campaigns' />
          ) : null}
          <SocialListingScheduleSection
            campaignFormat={selectedCampaign?.format ?? 'ONGOING'}
            draft={draft}
            setDraft={setDraft}
          />
          <SocialListingExpectationsSection draft={draft} setDraft={setDraft} />

          {deleteDraft.error ? <Alert color='red'>{errorMessage(deleteDraft.error)}</Alert> : null}
          {save.error ? <Alert color='red'>{errorMessage(save.error)}</Alert> : null}
          {saveAndOpen.error ? <Alert color='red'>{errorMessage(saveAndOpen.error)}</Alert> : null}
          {changeStatus.error ? (
            <Alert color='red'>{errorMessage(changeStatus.error)}</Alert>
          ) : null}
          <div className={styles.actions}>
            {status === 'DRAFT' ? (
              <Button
                disabled={busy || save.isPending}
                loading={saveAndOpen.isPending}
                type='button'
                onClick={() => saveAndOpen.mutate()}
              >
                Save and open
              </Button>
            ) : null}
            <Button
              disabled={busy}
              loading={save.isPending}
              type='submit'
              variant={status === 'DRAFT' ? 'default' : 'filled'}
            >
              {status === 'CLOSED' ? 'Return to draft' : 'Save listing'}
            </Button>
            {status === 'OPEN' ? (
              <Button
                disabled={save.isPending || busy}
                loading={changeStatus.isPending}
                type='button'
                variant='default'
                onClick={() => changeStatus.mutate('close')}
              >
                Close listing
              </Button>
            ) : null}
            {listing.data?.status === 'DRAFT' ? (
              <Button
                color='red'
                disabled={save.isPending || changeStatus.isPending || saveAndOpen.isPending}
                loading={deleteDraft.isPending}
                type='button'
                variant='subtle'
                onClick={() => {
                  if (window.confirm('Delete this Social listing draft?')) deleteDraft.mutate()
                }}
              >
                Delete draft
              </Button>
            ) : null}
          </div>
        </form>
      ) : null}

      {listing.data && section === 'applications' ? (
        <SocialListingApplications listingPublicId={listing.data.listingPublicId} />
      ) : null}

      {listing.data && section === 'invitations' ? (
        <SocialListingInvitations
          invitePublicId={invitePublicId}
          listingPublicId={listing.data.listingPublicId}
        />
      ) : null}
    </section>
  )
}
