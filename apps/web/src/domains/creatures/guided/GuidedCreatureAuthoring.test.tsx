import { MantineProvider } from '@mantine/core'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ConvexReactClient } from 'convex/react'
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

const mutation = vi.fn()
const savedDraft = () => mutation.mock.calls.at(-1)?.[1].payload

const session = authoredFormFactories.creature.createSession?.({
  data: createEditLoaderData('creature', 'ownedDraft').authoringData,
  mode: 'edit',
  convexClient: { mutation } as unknown as ConvexReactClient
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
        <button
          onClick={() =>
            void creatureSession.operations.saveDraft(
              creatureSession.normalizeForSubmit(form.state.values)
            )
          }
        >
          Save draft
        </button>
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

it('drops the XP its author chose when a new rating decides it', async () => {
  const user = userEvent.setup()
  render(<Harness />)
  await user.click(screen.getByRole('button', { name: 'Next' }))
  const choose = async (field: string | RegExp, option: string) => {
    await user.click(screen.getByRole('combobox', { name: field }))
    await user.click(screen.getByRole('option', { name: option }))
  }
  await choose('Challenge rating', '0')
  await choose(/^XP/, '10')
  await user.click(screen.getByRole('button', { name: 'Save draft' }))
  expect(savedDraft()).toHaveProperty('xp', 10)

  await choose('Challenge rating', '5')
  expect(screen.getByRole('status', { name: 'XP' })).toHaveTextContent('1,800')
  await user.click(screen.getByRole('button', { name: 'Save draft' }))
  expect(savedDraft()).toMatchObject({
    challengeRatingId: srdSystemRecord.challengeRatings.find(({ code }) => code === 'CR_5')!.id
  })
  expect(savedDraft()).toHaveProperty('xp', undefined)
})
