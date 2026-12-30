import { uuidSchema } from '@artificer-toolkit/schema/api/campaignContractSchemas'

type AuthoredDetailSearch = {
  view?: 'active' | 'draft'
  /** The Campaign whose share a member reads the record through. */
  campaignId?: string
}

export function validateAuthoredDetailSearch(
  search: Record<string, unknown>
): AuthoredDetailSearch {
  const campaignId = uuidSchema.safeParse(search.campaignId)
  return {
    ...(search.view === 'draft' ? { view: 'draft' as const } : {}),
    ...(campaignId.success ? { campaignId: campaignId.data } : {})
  }
}

export function authoredDetailSearchFor(view: AuthoredDetailSearch['view']) {
  return view === 'draft' ? { view } : {}
}

export function resolveAuthoredDetailView(
  search: AuthoredDetailSearch,
  pathname: string
): 'active' | 'draft' {
  return pathname.replace(/\/$/, '').endsWith('/edit') ? 'draft' : (search.view ?? 'active')
}
