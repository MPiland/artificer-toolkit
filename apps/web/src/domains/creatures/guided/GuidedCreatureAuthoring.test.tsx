import { MantineProvider } from '@mantine/core'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import {
  authoredRouteStorySystem,
  createEditLoaderData
} from '#domains/authoredRouteStory.fixtures'
import { useAppForm } from '#forms/app-form/AppForm'
import { authoredFormFactories } from '#forms/factories/authoredFormFactories'
import { GuidedCreatureAuthoring } from './GuidedCreatureAuthoring'

vi.mock('#forms/AuthoringArtworkControl', () => ({ AuthoringArtworkControl: () => null }))
vi.mock('#forms/layout/AuthoringFormContext', () => ({
  useAuthoringActions: () => ({ cancel: vi.fn() }),
  useAuthoringSession: () => ({ cancelHref: '/creatures', cancelLabel: 'Cancel' })
}))

const session = authoredFormFactories.creature.createSession?.({
  data: createEditLoaderData('creature', 'ownedDraft').authoringData,
  mode: 'edit'
})
if (!session) throw new Error('Expected the Creature draft session.')
const creatureSession = session
const system = { ...authoredRouteStorySystem, challengeRatings: srdSystemRecord.challengeRatings }

function Harness() {
  const form = useAppForm({ defaultValues: creatureSession.initialValues })
  return (
    <MantineProvider env='test'>
      <form.AppForm>
        <GuidedCreatureAuthoring
          form={form}
          session={creatureSession}
          system={system}
          onAdvanced={undefined}
          onStateChange={vi.fn()}
        />
      </form.AppForm>
    </MantineProvider>
  )
}

it('shows the XP of the chosen rating, and asks for it where the rating has a choice', async () => {
  const user = userEvent.setup()
  render(<Harness />)
  await user.click(screen.getByRole('button', { name: 'Next' }))
  expect(screen.getByRole('status', { name: 'XP' })).toHaveTextContent('50')

  await user.click(screen.getByRole('combobox', { name: 'Challenge rating' }))
  await user.click(screen.getByRole('option', { name: '0' }))
  expect(screen.queryByRole('status', { name: 'XP' })).not.toBeInTheDocument()
  const choice = screen.getByRole('combobox', { name: /^XP/ })
  expect(choice).toHaveValue('')
  await user.click(choice)
  await user.click(screen.getByRole('option', { name: '10' }))
  expect(choice).toHaveValue('10')
})
