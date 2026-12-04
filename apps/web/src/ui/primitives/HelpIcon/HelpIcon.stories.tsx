import type { Meta, StoryObj } from '@storybook/tanstack-react'
import { expect, userEvent, waitFor, within } from 'storybook/test'
import { HelpIcon } from './HelpIcon'

const meta = {
  title: 'UI/Primitives/HelpIcon',
  component: HelpIcon,
  tags: ['ai-generated', 'needs-work'],
  parameters: { layout: 'centered' }
} satisfies Meta<typeof HelpIcon>

export default meta

type Story = StoryObj<typeof meta>

export const ShortContent: Story = {
  args: { label: 'X-card', children: 'Anyone can tap a card to skip a scene, no questions asked.' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'About X-card' }))
    await waitFor(async () =>
      expect(await within(document.body).findByText(/Anyone can tap a card/)).toBeVisible()
    )
  }
}

export const LongContent: Story = {
  args: {
    label: 'Noticing concealed zones',
    children:
      'GM prompt quietly tells only the GM when a Character who does not know of a concealed zone could spot it. Search only waits for a player to search and the GM to decide. This is deliberately long so the popover wraps within its width on narrow screens.'
  }
}
