import { NumberInput, Select, Switch } from '@mantine/core'
import type { Meta, StoryObj } from '@storybook/tanstack-react'
import { expect } from 'storybook/test'
import { SettingRow, SettingsSection } from './SettingsLayout'

const longHelp =
  'This explanation is intentionally long so that it wraps inside the popover and proves that long descriptions never reach the row layout or push a control out of line.'

const meta = {
  title: 'Campaigns/Table settings/Settings layout',
  component: SettingsSection,
  tags: ['ai-generated', 'needs-work'],
  parameters: { layout: 'padded' },
  args: { title: 'Rules automation', children: null }
} satisfies Meta<typeof SettingsSection>

export default meta

type Story = StoryObj<typeof meta>

function controlLefts(canvasElement: HTMLElement) {
  return ['Mode', 'A much longer setting label that wraps onto several lines on a phone']
    .map((label) => canvasElement.querySelector<HTMLElement>(`[aria-label="${label}"]`))
    .map((control) => control?.getBoundingClientRect().left)
}

function Rows() {
  return (
    <>
      <SettingRow help='Short help.' label='Mode'>
        {(id) => (
          <Select aria-label='Mode' data={['Assisted', 'Manual']} id={id} value='Assisted' />
        )}
      </SettingRow>
      <SettingRow
        help={longHelp}
        label='A much longer setting label that wraps onto several lines on a phone'
      >
        {(id) => (
          <NumberInput
            aria-label='A much longer setting label that wraps onto several lines on a phone'
            id={id}
            placeholder='e.g. 7'
          />
        )}
      </SettingRow>
      <SettingRow label='Cover'>
        {(id) => <Switch aria-label='Cover' checked id={id} readOnly />}
      </SettingRow>
    </>
  )
}

export const ShortAndLongLabels: Story = {
  render: (args) => (
    <SettingsSection {...args}>
      <Rows />
    </SettingsSection>
  ),
  play: async ({ canvasElement }) => {
    const [first, second] = controlLefts(canvasElement)
    await expect(first).toBeDefined()
    await expect(second).toBe(first)
  }
}
