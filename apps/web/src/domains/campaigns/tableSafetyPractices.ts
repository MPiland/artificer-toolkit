import type { TableSafetyPracticeDto } from '@artificer-toolkit/schema/api/tableSafety'

export const tableSafetyPracticeOptions = [
  {
    value: 'SESSION_ZERO',
    label: 'Session zero',
    description:
      'The group talks through expectations, tone and boundaries together before the first session.'
  },
  {
    value: 'LINES_AND_VEILS',
    label: 'Lines and veils',
    description:
      'Lines are topics that never appear in play; veils are topics that happen off-screen without detail.'
  },
  {
    value: 'X_CARD',
    label: 'X-card',
    description:
      'Anyone can signal to skip or change a scene at any time, with no explanation needed.'
  },
  {
    value: 'OPEN_DOOR',
    label: 'Open door',
    description:
      'Players can step away or leave the table whenever they need to, no questions asked.'
  },
  {
    value: 'SCRIPT_CHANGE',
    label: 'Script change',
    description:
      'Players can ask to pause, rewind, fast-forward or skip a scene, like a remote control for the story.'
  },
  {
    value: 'OTHER',
    label: 'Other',
    description: 'The host uses another method, described in the safety details of the listing.'
  }
] as const satisfies readonly {
  value: TableSafetyPracticeDto
  label: string
  description: string
}[]
