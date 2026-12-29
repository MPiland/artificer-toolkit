import { List } from '@mantine/core'
import { Brain, CircleDot, Sparkles, TriangleAlert, type LucideIcon } from 'lucide-react'
import {
  statusCategoryColours,
  type VttStatusCategory,
  type VttTokenPresentation
} from './vttSceneRenderer.model'

const categoryIcons = {
  CONCENTRATION: Brain,
  HARMFUL: TriangleAlert,
  BENEFICIAL: Sparkles,
  OTHER: CircleDot
} as const satisfies Record<VttStatusCategory, LucideIcon>

/** Each status by name, with its category icon in the colour of the matching outer-ring segment. */
export function CampaignVttTokenStatusRows({
  statuses
}: {
  statuses: VttTokenPresentation['statuses']
}) {
  return (
    <List listStyleType='none' size='xs' spacing={2}>
      {statuses.map((status) => {
        const Icon = categoryIcons[status.category]
        return (
          <List.Item
            icon={
              <Icon
                aria-hidden
                color={`#${statusCategoryColours[status.category].toString(16).padStart(6, '0')}`}
                size={14}
              />
            }
            key={status.id}
            title={status.description}
          >
            {status.label}
          </List.Item>
        )
      })}
    </List>
  )
}
