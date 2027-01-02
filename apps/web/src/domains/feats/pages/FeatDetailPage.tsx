import { Alert, Button, Stack } from '@mantine/core'
import { useNavigate } from '@tanstack/react-router'
import { useConvex } from 'convex/react'
import { featAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/feat'
import { describePrerequisiteGroups } from '@artificer-toolkit/shared/core'
import { type AuthoredDraftDto, type FeatResponseDto } from '@artificer-toolkit/schema/api/content'
import { type FeatAuthoredDto } from '@artificer-toolkit/schema/subjects/feat'
import {
  AuthoredDetailItemList,
  AuthoredDetailLayout,
  AuthoredDetailProse,
  buildAuthoredDetailNotice,
  buildDetailStatusLabels,
  compactAuthoredDetailActions,
  compactAuthoredDetailSections,
  escapeHtml,
  hasDetailText,
  resolveAuthoredDetailState,
  toDetailItems,
  useAuthoredDetailActions,
  useAuthoredExportAction,
  type AuthoredDetailSectionModel,
  buildDraftViewAction,
  UnfinishedDraftState
} from '#components/AuthoredDetail'
import { createAuthoredOperations } from '#app/data/authoredOperations'
import { queryKeys } from '#app/lib/queryKeys'
import { buildFeatRouteParams } from '#app/routing/authoredRouteParams'

export function FeatDetailPage({
  draft,
  featId,
  response,
  view
}: {
  draft: AuthoredDraftDto | null
  featId: string
  response: FeatResponseDto
  view: 'active' | 'draft'
}) {
  const navigate = useNavigate()
  const operations = createAuthoredOperations('FEAT', useConvex())
  const viewActive = view === 'active'
  const detailState = resolveAuthoredDetailState({
    draft,
    response,
    schema: featAuthoredDtoSchema,
    viewActive
  })
  const actions = useAuthoredDetailActions({
    deleteActive: operations.deleteActive,
    discard: operations.discardDraft,
    detailSubjectQueryKey: queryKeys.content.feats.detailRoot(featId),
    domainLabel: 'Feat',
    domainQueryKey: queryKeys.content.feats.all(),
    draftQueryKey: queryKeys.content.feats.draft(featId),
    duplicate: operations.duplicate,
    hasActiveContent: detailState.hasActiveContent,
    id: featId,
    navigateEdit: async (subject) =>
      navigate({
        params: buildFeatRouteParams(subject.publicId, subject.label),
        to: '/feats/$featPublicId/$featSlug/edit'
      }),
    navigateList: async () => navigate({ to: '/feats' })
  })

  const exportAction = useAuthoredExportAction({
    canExport: detailState.provenance.kind === 'OWNED' && detailState.permissions.canEdit,
    id: featId,
    label: detailState.item?.label ?? 'Feat',
    subjectKind: 'FEAT',
    view: detailState.mode === 'draft' ? 'draft' : 'active'
  })

  if (detailState.mode === 'invalid-draft-only') {
    return (
      <>
        <UnfinishedDraftState
          domainLabel='Feat'
          isDeleting={actions.isDeleting}
          onDelete={() =>
            actions.deleteContent({
              id: featId,
              kind: 'draft',
              label: detailState.draft?.label ?? 'feat draft'
            })
          }
          onResume={() =>
            navigate({
              to: '/feats/$featPublicId/$featSlug/edit',
              params: buildFeatRouteParams(
                detailState.draft?.publicId ?? featId,
                detailState.draft?.label ?? 'feat draft'
              )
            })
          }
        />
        {actions.deleteConfirmation}
      </>
    )
  }

  if (!detailState.item) {
    return (
      <Stack>
        <Alert color='yellow'>That feat could not be found.</Alert>
        <Button onClick={() => navigate({ to: '/feats' })}>Back to feats</Button>
      </Stack>
    )
  }

  const item = detailState.item
  const featParams = buildFeatRouteParams(
    draft?.publicId ?? response?.publicId ?? featId,
    item.label
  )
  const pageActions = compactAuthoredDetailActions([
    detailState.mode === 'draft'
      ? {
          label: 'Resume Draft',
          tone: 'primary',
          onClick: () =>
            navigate({
              to: '/feats/$featPublicId/$featSlug/edit',
              params: featParams
            })
        }
      : detailState.permissions.canEdit
        ? {
            label: 'Edit',
            tone: 'primary',
            onClick: () =>
              navigate({
                to: '/feats/$featPublicId/$featSlug/edit',
                params: featParams
              })
          }
        : null,
    buildDraftViewAction({
      draft: detailState.draft,
      hasInvalidDraft: detailState.hasInvalidDraft,
      mode: detailState.mode,
      onDiscard: () => void actions.discardDraft(),
      onView: () =>
        navigate({
          to: '/feats/$featPublicId/$featSlug',
          params: featParams,
          search: { view: 'draft' }
        })
    }),
    detailState.mode === 'active' && !detailState.draft && detailState.permissions.canCopy
      ? {
          label: 'Duplicate',
          tone: 'secondary',
          disabled: actions.isDuplicating,
          loading: actions.isDuplicating,
          onClick: () => void actions.duplicateToDraft()
        }
      : null,
    detailState.permissions.canDelete
      ? {
          label: 'Delete',
          tone: 'danger',
          disabled: actions.isDeleting,
          loading: actions.isDeleting,
          onClick: () =>
            actions.deleteContent({
              id: featId,
              kind: detailState.mode === 'draft' ? 'draft' : 'active',
              label: item.label
            })
        }
      : null,
    exportAction,
    {
      label: 'Create New',
      tone: 'secondary',
      onClick: () => navigate({ to: '/feats/new' })
    }
  ])

  return (
    <>
      <AuthoredDetailLayout
        actions={pageActions}
        actionsDisabled={actions.isDetailOperationPending}
        artworkTarget={{
          lookup: {
            type: 'AUTHORED_IMAGE',
            subjectKind: 'FEAT',
            subjectId: featId,
            scope: detailState.mode === 'draft' ? 'DRAFT' : 'ACTIVE'
          },
          attach: {
            type: 'AUTHORED_IMAGE',
            subjectKind: 'FEAT',
            subjectId: featId
          }
        }}
        eyebrow='Feat'
        facts={[]}
        notice={buildAuthoredDetailNotice({
          canViewActive: detailState.canViewActive,
          domainLabel: 'Feat',
          hasInvalidDraft: detailState.hasInvalidDraft,
          isViewingActive: viewActive,
          mode: detailState.mode,
          onResumeDraft: () =>
            navigate({
              to: '/feats/$featPublicId/$featSlug/edit',
              params: buildFeatRouteParams(detailState.draft?.publicId ?? featId, item.label)
            }),
          onViewActive: () =>
            navigate({
              to: '/feats/$featPublicId/$featSlug',
              params: featParams
            }),
          onViewDraft: () =>
            navigate({
              to: '/feats/$featPublicId/$featSlug',
              params: featParams,
              search: { view: 'draft' }
            })
        })}
        pendingOperation={actions.pendingOperation}
        sections={getFeatSections(item)}
        showSectionNav={false}
        status={buildDetailStatusLabels({
          draft: detailState.draft,
          mode: detailState.mode,
          provenance: detailState.provenance,
          status: item.status
        })}
        title={item.label}
      />
      {actions.deleteConfirmation}
    </>
  )
}

function getFeatSections(feat: FeatAuthoredDto): AuthoredDetailSectionModel[] {
  const prerequisiteHtml = formatPrerequisiteHtml(feat.prerequisites)
  const detailItems = toDetailItems(feat.details)
  const featureItems = toDetailItems(feat.features).map((item) => ({
    id: item.id,
    title: item.title,
    description: item.description
  }))

  return compactAuthoredDetailSections([
    hasDetailText(feat.description)
      ? {
          id: 'description',
          title: 'Description',
          content: <AuthoredDetailProse html={feat.description} />
        }
      : null,
    prerequisiteHtml
      ? {
          id: 'requirements',
          title: 'Prerequisites',
          content: <AuthoredDetailProse html={prerequisiteHtml} />
        }
      : null,
    detailItems.length
      ? {
          id: 'details',
          title: 'Details',
          content: (
            <AuthoredDetailItemList empty='No feat details have been added.' items={detailItems} />
          )
        }
      : null,
    featureItems.length
      ? {
          id: 'features',
          title: 'Features',
          content: (
            <AuthoredDetailItemList
              empty='No feat features have been added.'
              items={featureItems}
            />
          )
        }
      : null
  ])
}

function formatPrerequisiteHtml(prerequisites: FeatAuthoredDto['prerequisites']): string {
  const groups = describePrerequisiteGroups(prerequisites)
  if (!groups.length) return ''

  return `<ul>${groups.map((group) => `<li>${escapeHtml(group)}</li>`).join('')}</ul>`
}
