import { api } from '@artificer-toolkit/apis/convex/api'
import { accountProfileDtoSchema } from '@artificer-toolkit/schema/api/account'
import { useConvexAuth, useQuery } from 'convex/react'

/** The signed-in account's live profile, or undefined while loading, signed out, or malformed. */
export function useAccountProfile() {
  const { isAuthenticated } = useConvexAuth()
  const profile: unknown = useQuery(api.account.profile, isAuthenticated ? {} : 'skip')
  const parsed = accountProfileDtoSchema.safeParse(profile)
  return parsed.success ? parsed.data : undefined
}
