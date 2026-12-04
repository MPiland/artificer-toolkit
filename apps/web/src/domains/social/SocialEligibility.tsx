import { Alert, Text, Title } from '@mantine/core'
import { LoadingState } from '#app/ui/primitives/LoadingState'
import { useQuery } from '@tanstack/react-query'
import { convexQuery } from '@convex-dev/react-query'
import { api as convexApi } from '@artificer-toolkit/apis/convex/api'
import { Outlet } from '@tanstack/react-router'
import * as styles from './SocialEligibility.css'

export function SocialEligibility() {
  const eligibility = useQuery(convexQuery(convexApi.social.profiles.getEligibility, {}))

  if (eligibility.isPending) {
    return <LoadingState label='Loading Social Hub' />
  }

  if (eligibility.isError) {
    return <Alert color='red'>Social Hub is unavailable. Reload the page to try again.</Alert>
  }

  if (!eligibility.data.eligible) {
    return (
      <section className={styles.narrowPage} aria-labelledby='social-unavailable-title'>
        <div className={styles.panel}>
          <Title id='social-unavailable-title' order={1}>
            Social Hub unavailable
          </Title>
          <Text c='dimmed'>This account cannot currently use Social Hub.</Text>
        </div>
      </section>
    )
  }

  return <Outlet />
}
