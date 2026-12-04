import type { Meta, StoryObj } from '@storybook/tanstack-react'
import {
  campaignPlaySettingsDtoSchema,
  campaignPlaySettingsOptionsDtoSchema
} from '@artificer-toolkit/schema/api/campaignSettings'
import { expect } from 'storybook/test'
import { createTabletopCampaign } from '../../vtt/CampaignTabletop.stories.fixtures'
import { CampaignTableSettingsForm } from './CampaignTableSettings'

const campaign = createTabletopCampaign('OWNER')

const meta = {
  title: 'Campaigns/Table settings/Table tab',
  component: CampaignTableSettingsForm,
  tags: ['ai-generated', 'needs-work'],
  parameters: { layout: 'padded' },
  args: {
    campaign,
    options: campaignPlaySettingsOptionsDtoSchema.parse({
      initiativePolicies: [],
      optionalCombatRules: []
    }),
    settings: campaignPlaySettingsDtoSchema.parse({
      campaignId: campaign.id,
      normalCadenceDays: null,
      expectedDurationMinutes: null,
      quorum: null,
      absentCharacterPolicy: null,
      contentGuidance: null,
      allowedContentRules: null,
      tableConduct: null,
      contentBoundaries: null,
      safetyPractices: ['SESSION_ZERO', 'X_CARD'],
      liveSafetyMethod: null,
      automationMode: 'ASSISTED',
      trackAmmunition: false,
      zoneNoticing: 'GM_PROMPT',
      automaticCover: true,
      reactionSeconds: 5,
      initiativePolicyDefinitionId: null,
      initiativeTieDefinitionId: null,
      optionalCombatRuleDefinitionIds: [],
      version: 1,
      updatedAt: '2026-08-30T00:00:00.000Z'
    })
  }
} satisfies Meta<typeof CampaignTableSettingsForm>

export default meta

type Story = StoryObj<typeof meta>

export const EmptyDefaults: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { name: 'Schedule' })).toBeVisible()
    await expect(canvas.getByRole('heading', { name: 'Safety' })).toBeVisible()
    await expect(canvas.getByPlaceholderText('e.g. 7')).toBeVisible()
  }
}
