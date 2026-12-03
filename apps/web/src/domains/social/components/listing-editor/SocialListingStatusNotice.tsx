import { Badge, Text } from '@mantine/core'
import type { SocialListingDto } from '@artificer-toolkit/schema/api/socialHub'
import { formatEnumLabel } from '#components/AuthoredDetail'
import * as styles from './SocialListingStatusNotice.css'

const statusExplanation: Record<SocialListingDto['status'], string> = {
  DRAFT:
    'Players cannot see a draft and it cannot send invitations. Use Save and open to publish it.',
  OPEN: 'Players can find this listing and apply, and you can send invitations.',
  CLOSED:
    'Players cannot find or apply to a closed listing and it cannot send invitations. Return it to draft to edit it, then open it again.'
}

/** Shows where a listing is in Draft, Open, Closed. A listing that is not saved yet is a draft. */
export function SocialListingStatusNotice({ status }: { status: SocialListingDto['status'] }) {
  return (
    <div className={styles.notice}>
      <Badge variant='light'>{formatEnumLabel(status)}</Badge>
      <Text size='sm'>{statusExplanation[status]}</Text>
    </div>
  )
}
