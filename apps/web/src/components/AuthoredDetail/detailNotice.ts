import type { AuthoredDetailNotice } from './AuthoredDetail.types'

export function buildAuthoredDetailNotice({
  canViewActive,
  domainLabel,
  hasInvalidDraft,
  isViewingActive,
  mode,
  onResumeDraft,
  onViewActive,
  onViewDraft
}: {
  canViewActive: boolean
  domainLabel: string
  hasInvalidDraft: boolean
  isViewingActive: boolean
  mode: string
  onResumeDraft: () => void
  onViewActive: () => void
  onViewDraft: () => void
}): AuthoredDetailNotice | undefined {
  const lowerLabel = domainLabel.toLowerCase()

  if (hasInvalidDraft) {
    return {
      tone: 'draft',
      title: 'Draft not finished',
      body: `Your draft isn't finished, so this shows the active ${lowerLabel}. Resume the draft to complete it.`,
      action: { label: 'Resume draft', tone: 'secondary', onClick: onResumeDraft }
    }
  }

  if (!canViewActive && mode !== 'draft') return undefined

  return {
    tone: 'draft',
    title: canViewActive ? 'Draft preview' : 'Draft only',
    body: canViewActive
      ? isViewingActive
        ? `You are viewing the active ${lowerLabel}. A draft is still available to resume.`
        : `You are previewing the draft. The active ${lowerLabel} remains unchanged until you activate it.`
      : `This ${lowerLabel} has not been activated yet.`,
    action: canViewActive
      ? {
          label: isViewingActive ? 'View draft' : 'View active',
          tone: 'secondary',
          onClick: isViewingActive ? onViewDraft : onViewActive
        }
      : undefined
  }
}
