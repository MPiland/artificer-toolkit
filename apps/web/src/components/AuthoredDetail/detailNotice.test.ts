import { vi } from 'vitest'
import { buildAuthoredDetailNotice } from './detailNotice'

describe('buildAuthoredDetailNotice', () => {
  it('keeps the draft switcher visible while viewing active content with a draft', () => {
    const notice = buildAuthoredDetailNotice({
      canViewActive: true,
      domainLabel: 'Spell',
      hasInvalidDraft: false,
      isViewingActive: true,
      mode: 'active',
      onResumeDraft: vi.fn(),
      onViewActive: vi.fn(),
      onViewDraft: vi.fn()
    })

    expect(notice?.title).toBe('Draft preview')
    expect(notice?.action?.label).toBe('View draft')
    expect(notice?.body).toContain('active spell')
  })

  it('says an unfinished draft is not finished and resumes it over the active version', () => {
    const onResumeDraft = vi.fn()
    const notice = buildAuthoredDetailNotice({
      canViewActive: true,
      domainLabel: 'Spell',
      hasInvalidDraft: true,
      isViewingActive: false,
      mode: 'active',
      onResumeDraft,
      onViewActive: vi.fn(),
      onViewDraft: vi.fn()
    })

    notice?.action?.onClick?.()

    expect(notice?.body).toContain("isn't finished")
    expect(notice?.action?.label).toBe('Resume draft')
    expect(onResumeDraft).toHaveBeenCalledOnce()
  })
})
