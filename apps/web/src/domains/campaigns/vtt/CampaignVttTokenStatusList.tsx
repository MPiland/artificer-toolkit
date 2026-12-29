import { Text } from '@mantine/core'
import { CampaignVttTokenStatusRows } from './CampaignVttTokenStatusRows'
import type { VttTokenPresentation } from './vttSceneRenderer.model'
import * as styles from './CampaignVttStage.css'

/**
 * Names every status of the selected token. Its outer ring shows at most eight segments, so this is where all of them are read.
 */
export function CampaignVttTokenStatusList({
  dispositionLabel,
  label,
  statuses
}: {
  dispositionLabel: VttTokenPresentation['dispositionLabel']
  label: string
  statuses: VttTokenPresentation['statuses']
}) {
  return (
    <section aria-label={`${label} statuses`} className={styles.tokenStatusPanel}>
      <Text fw={650} size='xs'>
        {label}
      </Text>
      {dispositionLabel ? <Text size='xs'>{dispositionLabel}</Text> : null}
      <CampaignVttTokenStatusRows statuses={statuses} />
    </section>
  )
}
