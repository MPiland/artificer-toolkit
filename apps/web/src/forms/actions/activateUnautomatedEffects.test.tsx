import { notifications } from '@mantine/notifications'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConvexReactClient } from 'convex/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AuthoredDraftResult } from '@artificer-toolkit/schema/api/authoredDrafts'
import type { AuthoredPublicationResult } from '@artificer-toolkit/schema/api/authoredPublication'
import { DND5E_SYSTEM_ID } from '@artificer-toolkit/rules-runtime/systems/dnd5e/identity'
import { createEmptySpell } from '#domains/spells/spellAuthoring.utils'
import { createInitialSession } from '#forms/layout/authoringSessionState'
import { AppProviders } from '#app/providers/AppProviders'
import { createActivateAction } from './authoringActionBuilders'

const NOTICE = "This will save, but the game can't run it automatically yet."
const client = new ConvexReactClient('https://unit-test.convex.cloud')
const spell = { ...createEmptySpell({ systemId: DND5E_SYSTEM_ID }), magicSchoolId: 'school' }
const draft: AuthoredDraftResult = {
  subjectKind: 'SPELL',
  subjectId: spell.id,
  systemId: spell.systemId,
  publicId: 'public-id',
  userId: 'owner',
  label: 'Storm Ward',
  status: 'DRAFT',
  draftState: 'DRAFT_ONLY',
  baseActiveUpdatedAt: null,
  updatedAt: '2026-09-04T12:00:00.001Z',
  payload: spell
}

afterEach(() => {
  notifications.clean()
  vi.restoreAllMocks()
})

/** Activates the Spell session the way the form does; the Convex client is the faked network. */
async function activateWith(unautomatedLabels: string[]) {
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
  const { actionFactory, operations } = createInitialSession(
    { domain: 'spell', mode: 'create', data: { system: null, systems: [{ id: spell.systemId }] } },
    client
  ).authoredSession!
  const navigate = vi.fn(async () => undefined)
  render(
    <AppProviders env='test'>
      <main />
    </AppProviders>
  )

  await createActivateAction({
    activateMutation: { mutateAsync: operations.activate },
    buildRouteParams: actionFactory.buildRouteParams,
    detailPath: actionFactory.activatePath,
    messages: actionFactory.messages,
    navigate,
    notifier: notifications
  })(spell)

  return { activateSuccess: actionFactory.messages.activateSuccess, navigate }
}

describe('activating content with Effects the game cannot run (RULES-3.4)', () => {
  it('still activates and names the Effects under the notice, closable by keyboard', async () => {
    const user = userEvent.setup()

    const { activateSuccess, navigate } = await activateWith(['Storm Ward (effect 2)'])

    const notice = await screen.findByRole('alert')
    expect(within(notice).getByText(NOTICE)).toBeVisible()
    expect(within(notice).getByText('Storm Ward (effect 2)')).toBeVisible()
    expect(screen.queryByText(activateSuccess)).toBeNull()
    expect(navigate).toHaveBeenCalledOnce()

    const dismiss = within(notice).getByRole('button', { name: 'Dismiss' })
    dismiss.focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  })

  it('says the sentence once and caps a long list of names', async () => {
    await activateWith(['Aura', 'Bolt', 'Cage', 'Dart', 'Echo', 'Fume'])

    const notice = await screen.findByRole('alert')
    expect(within(notice).getAllByText(NOTICE)).toHaveLength(1)
    expect(
      within(notice).getByText(
        (_, element) => element?.textContent === 'Aura\nBolt\nCage\nDart\nand 2 more'
      )
    ).toBeVisible()
    expect(within(notice).queryByText(/Echo|Fume/)).toBeNull()
  })

  it('keeps the plain success message when the game runs every Effect', async () => {
    const { activateSuccess } = await activateWith([])

    expect(await screen.findByText(activateSuccess)).toBeVisible()
    expect(screen.queryByText(NOTICE)).toBeNull()
  })
})
