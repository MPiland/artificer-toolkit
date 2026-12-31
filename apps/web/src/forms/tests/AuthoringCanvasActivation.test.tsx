import { notifications } from '@mantine/notifications'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConvexReactClient } from 'convex/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AuthoredDraftResult } from '@artificer-toolkit/schema/api/authoredDrafts'
import type { AuthoredPublicationResult } from '@artificer-toolkit/schema/api/authoredPublication'
import { fireball } from '@artificer-toolkit/source-data/srd/spells/fireball.js'
import { AuthoringCanvasHarness, fixtureNodeRuntimeClient } from '#test/AuthoringCanvasHarness'
import '#test/canvasMeasurements'
import { TestRouterProvider } from '#test/TestRouterProvider'
import { createActivateAction } from '../actions/authoringActionBuilders'
import { createInitialSession } from '../layout/authoringSessionState'

vi.mock('convex/react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('convex/react')>()),
  useConvex: () => fixtureNodeRuntimeClient
}))

afterEach(() => {
  cleanup()
  notifications.clean()
  vi.restoreAllMocks()
})

const NOTICE = "This will save, but the game can't run it automatically yet."
const client = new ConvexReactClient('https://unit-test.convex.cloud')
const draft: AuthoredDraftResult = {
  subjectKind: 'SPELL',
  // The stored subject id the publish call names.
  subjectId: '00000000-0000-4000-8000-0000000000c1',
  systemId: fireball.systemId,
  publicId: 'public-id',
  userId: 'owner',
  label: fireball.label,
  status: 'DRAFT',
  draftState: 'DRAFT_ONLY',
  baseActiveUpdatedAt: null,
  updatedAt: '2026-09-04T12:00:00.001Z',
  payload: fireball
}

/** The canvas over the Spell session's own activate action; the Convex client is the faked network. */
async function openFireball(unautomatedLabels: string[]) {
  const published: AuthoredPublicationResult = {
    subjectKind: 'SPELL',
    subjectId: draft.subjectId,
    publicId: draft.publicId,
    checksum: 'a'.repeat(64),
    activeUpdatedAt: '2026-09-04T12:00:01.000Z',
    unautomatedEffects: unautomatedLabels.map((label, index) => ({
      effectId: `00000000-0000-4000-8000-00000000000${index}`,
      label
    }))
  }
  vi.spyOn(client, 'mutation').mockResolvedValueOnce(draft).mockResolvedValueOnce(published)
  const { actionFactory, normalizeForSubmit, operations } = createInitialSession(
    {
      domain: 'spell',
      mode: 'create',
      data: { system: null, systems: [{ id: fireball.systemId }] }
    },
    client
  ).authoredSession!
  const activate = createActivateAction({
    activateMutation: { mutateAsync: operations.activate },
    buildRouteParams: actionFactory.buildRouteParams,
    detailPath: actionFactory.activatePath,
    messages: actionFactory.messages,
    navigate: async () => undefined,
    notifier: notifications
  })
  render(
    <TestRouterProvider>
      <AuthoringCanvasHarness
        initialValues={{ ...fireball }}
        onSave={(value) => void activate(normalizeForSubmit(value))}
      />
    </TestRouterProvider>
  )
  await screen.findByRole('group', { name: 'Fireball' }, { timeout: 30_000 })
  return { activateSuccess: actionFactory.messages.activateSuccess, user: userEvent.setup() }
}

describe("the canvas's Activate and Effects the game cannot run", () => {
  it('activates and names those Effects under the warning', async () => {
    const { activateSuccess, user } = await openFireball(['Fireball (effect 1)'])

    await user.click(screen.getByRole('button', { name: 'Activate' }))

    const notice = await screen.findByRole('alert', {}, { timeout: 30_000 })
    expect(within(notice).getByText(NOTICE)).toBeVisible()
    expect(within(notice).getByText('Fireball (effect 1)')).toBeVisible()
    expect(within(notice).getByRole('button', { name: 'Dismiss' })).toBeVisible()
    expect(screen.queryByText(activateSuccess)).toBeNull()
  }, 120_000)

  it('keeps the plain success message when the game runs every Effect', async () => {
    const { activateSuccess, user } = await openFireball([])

    await user.click(screen.getByRole('button', { name: 'Activate' }))

    expect(await screen.findByText(activateSuccess, {}, { timeout: 30_000 })).toBeVisible()
    expect(screen.queryByText(NOTICE)).toBeNull()
  }, 120_000)
})
