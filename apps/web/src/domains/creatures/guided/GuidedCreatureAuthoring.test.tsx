import { MantineProvider } from '@mantine/core'
import { nodeRuntimeNormalizeValuesRequestDtoSchema } from '@artificer-toolkit/schema/api/nodeRuntime'
import { srdSystemRecord } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ConvexReactClient } from 'convex/react'
import { expect, it, vi } from 'vitest'
import {
  authoredRouteStorySystem,
  createEditLoaderData
} from '#domains/authoredRouteStory.fixtures'
import { useAppForm } from '#forms/app-form/AppForm'
import { authoredFormFactories } from '#forms/factories/authoredFormFactories'
import { normalizeFixtureNodeRuntimeValues } from '#test/nodeRuntimeResolver'
import { GuidedCreatureAuthoring } from './GuidedCreatureAuthoring'

vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useConvex: () => ({
    query: async (_reference: unknown, input: unknown) =>
      normalizeFixtureNodeRuntimeValues(nodeRuntimeNormalizeValuesRequestDtoSchema.parse(input))
  })
}))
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

const openStats = async () => {
  const user = userEvent.setup()
  render(<Harness />)
  await user.click(screen.getByRole('button', { name: 'Next' }))
  const rating = screen.getByRole('combobox', { name: 'Challenge rating' })
  return {
    user,
    rating,
    chooseRating: async (label: string) => {
      await user.click(rating)
      await user.click(screen.getByRole('option', { name: label }))
    },
    save: () => user.click(screen.getByRole('button', { name: 'Save draft' }))
  }
}
const ratingId = (code: string) =>
  srdSystemRecord.challengeRatings.find((rating) => rating.code === code)!.id

it('fills in the XP of the chosen rating, and asks for it where the rating has a choice', async () => {
  const { user, chooseRating, save } = await openStats()
  expect(screen.getByRole('textbox', { name: 'XP' })).toHaveValue('50')
  await save()
  expect(savedDraft()).not.toHaveProperty('xp')

  await chooseRating('0')
  const choice = await screen.findByRole('combobox', { name: /^XP/ })
  expect(choice).toHaveValue('')
  await user.click(choice)
  await user.click(screen.getByRole('option', { name: '10' }))
  expect(choice).toHaveValue('10')
})

it('stores only an amount that differs from the rating', async () => {
  const { user, save } = await openStats()
  const xp = screen.getByRole('textbox', { name: 'XP' })
  await user.clear(xp)
  await user.type(xp, '75')
  await save()
  expect(savedDraft()).toHaveProperty('xp', 75)

  await user.clear(xp)
  expect(xp).toHaveValue('')
  await save()
  expect(xp).toHaveValue('50')
  expect(savedDraft()).toHaveProperty('xp', undefined)

  await user.clear(xp)
  await user.type(xp, '50')
  await save()
  expect(savedDraft()).toHaveProperty('xp', undefined)
})

it('asks before a new rating clears the XP its author typed', async () => {
  const { user, rating, chooseRating, save } = await openStats()
  const before = (rating as HTMLInputElement).value
  const xp = screen.getByRole('textbox', { name: 'XP' })
  await user.clear(xp)
  await user.type(xp, '75')

  await chooseRating('5')
  const refused = await screen.findByRole('dialog', { name: 'Clear hidden values?' })
  expect(refused).toHaveTextContent('Changing Challenge rating will clear XP.')
  await user.click(within(refused).getByRole('button', { name: 'Cancel' }))
  await waitFor(() => expect(refused).not.toBeInTheDocument())
  expect(rating).toHaveValue(before)
  expect(xp).toHaveValue('75')

  await chooseRating('5')
  await user.click(await screen.findByRole('button', { name: 'Clear and continue' }))
  await waitFor(() => expect(xp).toHaveValue('1,800'))
  await save()
  expect(savedDraft()).toMatchObject({ challengeRatingId: ratingId('CR_5') })
  expect(savedDraft()).toHaveProperty('xp', undefined)
})
