import type { LinkProps } from '@tanstack/react-router'
import type { AuthoredSubjectKindDto } from '@artificer-toolkit/schema/api/content'

export const campaignContentTypeOptions: Array<{
  value: AuthoredSubjectKindDto
  label: string
  /** Where a member starts a new record of this type. */
  createTo: NonNullable<LinkProps['to']>
}> = [
  { value: 'BACKGROUND', label: 'Background', createTo: '/backgrounds/new' },
  { value: 'CLASS', label: 'Class or subclass', createTo: '/classes/new' },
  { value: 'CREATURE', label: 'Creature', createTo: '/creatures/new' },
  { value: 'EQUIPMENT', label: 'Equipment', createTo: '/equipment/new' },
  { value: 'FEAT', label: 'Feat', createTo: '/feats/new' },
  { value: 'RACE', label: 'Race or heritage', createTo: '/races/new' },
  { value: 'SPELL', label: 'Spell', createTo: '/spells/new' },
  { value: 'VEHICLE', label: 'Vehicle', createTo: '/vehicles/new' }
]
