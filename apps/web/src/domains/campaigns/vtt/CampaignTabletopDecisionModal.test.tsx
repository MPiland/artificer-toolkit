import { Drawer } from '@mantine/core'
import { useState } from 'react'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import {
  encounterCommandResultDtoSchema,
  type EncounterCommandResultDto
} from '@artificer-toolkit/schema/api/encounters'
import { pendingEncounterRuleOccurrenceSummaryDtoSchema } from '@artificer-toolkit/schema/shared/encounterRuleOccurrence'
import { renderWithAppProviders } from '#test/renderWithAppProviders'
import { validated } from '../../../test/validatedFixture'
import { CampaignTabletopDecisionDrawer } from './CampaignTabletopDecisionDrawer'
import {
  createTabletopCampaign,
  tabletopCurrentUserId,
  tabletopGmEncounter
} from './CampaignTabletop.stories.fixtures'

vi.mock('#app/settings/useGmRollVisibilityPreference', () => ({
  useGmRollVisibilityPreference: () => ({
    gmRollVisibility: 'PUBLIC',
    setGmRollVisibility: vi.fn()
  })
}))

const [hero, warden] = tabletopGmEncounter.actors
const ironWill = { optionId: 'a'.repeat(64), label: 'Iron Will', remaining: 1 }
const oldSoldier = { optionId: 'b'.repeat(64), label: 'Old Soldier', remaining: 2 }

const failedSave = validated(pendingEncounterRuleOccurrenceSummaryDtoSchema)({
  kind: 'FAILED_SAVE_CHOICE',
  occurrenceId: '77777777-7777-4777-8777-777777777790',
  occurrenceVersion: 2,
  encounterVersion: tabletopGmEncounter.version,
  targetActorId: hero!.id,
  saveAbility: 'WISDOM',
  options: [ironWill, oldSoldier],
  allowedResponses: ['DECLINE', 'OPTION']
})
const contestCheck = validated(pendingEncounterRuleOccurrenceSummaryDtoSchema)({
  kind: 'CONTEST_CHECK',
  occurrenceId: failedSave.occurrenceId,
  occurrenceVersion: 2,
  encounterVersion: tabletopGmEncounter.version,
  rollerActorId: hero!.id,
  actionLabel: 'Grapple',
  requestId: 'contest',
  rollModes: [{ code: 'NORMAL', label: 'Normal', keep: 'FIRST' }],
  checks: ['Strength (Athletics)', 'Dexterity (Acrobatics)'].map((label, index) => ({
    checkDefinitionId: `77777777-7777-4777-8777-77777777779${index + 1}`,
    label,
    rollMode: 'NORMAL',
    keep: 'FIRST',
    derivedRollModeReasons: []
  })),
  allowedResponses: ['CONTEST_CHECK']
})
const nextFailedSave = { ...failedSave, occurrenceVersion: 3 }

const resolved = (failedSaveUseGone: string | null = null): EncounterCommandResultDto =>
  encounterCommandResultDtoSchema.parse({
    projection: tabletopGmEncounter,
    roll: null,
    occurrence: null,
    failedSaveUseGone
  })

/** The Character's player, and a GM who is not that player. */
const player = {
  campaign: createTabletopCampaign('PLAYER'),
  currentUserId: tabletopCurrentUserId
}
const gm = {
  campaign: createTabletopCampaign('OWNER'),
  currentUserId: '12121212-1212-4121-8121-121212121299'
}

type Props = Parameters<typeof CampaignTabletopDecisionDrawer>[0]

/** The decision beside a chat field and a map, as the stage shows it; `show` is a new pending decision. */
function renderDecision(props: Partial<Props> = {}) {
  const onResolve = vi.fn(props.onResolve ?? (async () => resolved()))
  let show: (pending: Props['pending']) => void = () => undefined
  function Table() {
    const [pending, setPending] = useState(props.pending === undefined ? failedSave : props.pending)
    show = (next) => act(() => setPending(next))
    return (
      <>
        <input aria-label='Chat message' />
        <button type='button'>Map</button>
        <CampaignTabletopDecisionDrawer
          viewer={player}
          connected
          encounter={tabletopGmEncounter}
          latestRoll={null}
          skipped={null}
          submitting={false}
          {...props}
          pending={pending}
          onResolve={onResolve}
        />
      </>
    )
  }
  renderWithAppProviders(<Table />)
  return { onResolve, show: (pending: Props['pending']) => show(pending), user: userEvent.setup() }
}

const dialog = () => screen.findByRole('dialog', { name: 'Pending decision' })
const badge = () => screen.getByRole('button', { name: 'Open pending decision' })
const expectClosed = () =>
  waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

describe('the failed-save modal', () => {
  it('opens itself for whoever must answer and spends the use they pick', async () => {
    const { onResolve, user } = renderDecision()
    const modal = within(await dialog())
    expect(modal.getByText('Your Wisdom save failed')).toBeVisible()
    expect(modal.getByText('1 left')).toBeVisible()
    expect(modal.queryByRole('button', { name: 'Cancel the action' })).not.toBeInTheDocument()

    await user.click(modal.getByRole('button', { name: 'Use Old Soldier, 2 left' }))
    expect(onResolve).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'RESOLVE_RULE_OCCURRENCE',
        occurrenceId: failedSave.occurrenceId,
        expectedOccurrenceVersion: failedSave.occurrenceVersion,
        resolution: { kind: 'OPTION', optionId: oldSoldier.optionId }
      })
    )
  })

  it('keeps the failure on a decline', async () => {
    const { onResolve, user } = renderDecision()
    await user.click(within(await dialog()).getByRole('button', { name: 'Keep the failure' }))
    expect(onResolve).toHaveBeenCalledWith(
      expect.objectContaining({ resolution: { kind: 'DECLINE' } })
    )
  })

  it.each([
    [
      'Look at the map',
      (user: ReturnType<typeof userEvent.setup>) =>
        user.click(screen.getByRole('button', { name: 'Look at the map' }))
    ],
    ['Esc', (user: ReturnType<typeof userEvent.setup>) => user.keyboard('{Escape}')],
    [
      'a click outside',
      (user: ReturnType<typeof userEvent.setup>) =>
        user.click(document.querySelector('.mantine-Modal-overlay')!)
    ]
  ])('is set aside by %s without answering, until its badge is pressed', async (_way, leave) => {
    const { onResolve, show, user } = renderDecision()
    await dialog()
    await leave(user)
    await expectClosed()
    expect(badge()).toHaveAccessibleDescription('Your Wisdom save failed')
    expect(badge()).toHaveFocus()

    // The same decision read again, even after a moment without one, stays aside.
    show({ ...failedSave })
    show(null)
    show({ ...failedSave })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(onResolve).not.toHaveBeenCalled()

    await user.click(badge())
    expect(within(await dialog()).getByText('Your Wisdom save failed')).toBeVisible()
  })

  it('opens again for a new decision after the last was set aside', async () => {
    const { show, user } = renderDecision()
    await dialog()
    await user.keyboard('{Escape}')
    await expectClosed()
    show(nextFailedSave)
    expect(await dialog()).toBeVisible()
  })

  it('opens for the GM only when no player answers for the creature', async () => {
    renderDecision({
      pending: { ...failedSave, targetActorId: warden!.id },
      viewer: gm
    })
    const modal = within(await dialog())
    expect(modal.getByText('Wisdom save failed')).toBeVisible()
    expect(modal.getByText(warden!.label)).toBeVisible()
  })

  it('waits behind the GM’s badge while a player answers', async () => {
    const { user } = renderDecision({ viewer: gm })
    expect(badge()).toHaveTextContent('Wisdom save failed')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await user.click(badge())
    expect(within(await dialog()).getByText(hero!.label)).toBeVisible()
  })
  it('lets the GM cancel the action, and says when a save must be answered instead', async () => {
    const { onResolve, user } = renderDecision({
      pending: { ...failedSave, targetActorId: warden!.id },
      viewer: gm
    })
    const modal = within(await dialog())
    await user.hover(modal.getByRole('button', { name: 'What Cancel the action does' }))
    expect(await screen.findByText(/has to be answered instead/)).toBeInTheDocument()
    await user.click(modal.getByRole('button', { name: 'Cancel the action' }))
    expect(onResolve).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'VOID_RULE_OCCURRENCE' })
    )
  })

  it('names a death save, which no ability is behind', async () => {
    renderDecision({ pending: { ...failedSave, saveAbility: null } })
    expect(within(await dialog()).getByText('Your death save failed')).toBeVisible()
  })

  it('says when the picked use was gone, after the decision itself has ended', async () => {
    const { show, user } = renderDecision({ onResolve: async () => resolved('Iron Will') })
    await user.click(within(await dialog()).getByRole('button', { name: 'Use Iron Will, 1 left' }))
    show(null)
    const notice = within(await dialog())
    expect(notice.getByText('Your Wisdom save failed')).toBeVisible()
    expect(
      notice.getByText('Iron Will has no uses left, so your save still fails. Nothing was spent.')
    ).toBeVisible()
    await user.click(notice.getByRole('button', { name: 'OK' }))
    await expectClosed()
  })
})

describe('a modal that opens by itself never interrupts', () => {
  it('leaves the focus and the keys with someone typing in chat', async () => {
    const { onResolve, show, user } = renderDecision({ pending: null })
    const chat = screen.getByLabelText('Chat message')
    await user.type(chat, 'I step')
    show(failedSave)
    await dialog()
    await user.keyboard(' back{Enter} ')
    expect(chat).toHaveFocus()
    expect(chat).toHaveValue('I step back ')
    expect(onResolve).not.toHaveBeenCalled()

    // Leaving the field hands the focus to the dialog.
    act(() => chat.blur())
    await waitFor(async () =>
      expect(await dialog()).toContainElement(document.activeElement as HTMLElement)
    )
  })

  it('takes no key meant for the map as an answer', async () => {
    const { onResolve, show, user } = renderDecision({ pending: null })
    screen.getByRole('button', { name: 'Map' }).focus()
    show(failedSave)
    const modal = await dialog()
    await waitFor(() => expect(modal).toContainElement(document.activeElement as HTMLElement))
    await user.keyboard('{Enter} ')
    expect(onResolve).not.toHaveBeenCalled()
  })

  it('waits for a pressed pointer, so a token being dragged is not dropped', async () => {
    const { show } = renderDecision({ pending: null })
    const map = screen.getByRole('button', { name: 'Map' })
    fireEvent.pointerDown(map)
    show(failedSave)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.pointerUp(map)
    expect(await dialog()).toBeVisible()
  })

  it.each([
    ['the question', ''],
    ['a button inside', '{Tab}']
  ])('leaves a drawer open beneath it when Esc is pressed on %s', async (_focus, keys) => {
    const onClose = vi.fn()
    const user = userEvent.setup()
    renderWithAppProviders(
      <>
        <Drawer opened title='Actions' onClose={onClose}>
          <button type='button'>Plan</button>
        </Drawer>
        <CampaignTabletopDecisionDrawer
          connected
          encounter={tabletopGmEncounter}
          latestRoll={null}
          pending={failedSave}
          skipped={null}
          submitting={false}
          viewer={player}
          onResolve={async () => resolved()}
        />
      </>
    )
    const modal = await dialog()
    await waitFor(() => expect(modal).toContainElement(document.activeElement as HTMLElement))
    if (keys) {
      await user.keyboard(keys)
      expect(document.activeElement?.tagName).toBe('BUTTON')
      expect(modal).toContainElement(document.activeElement as HTMLElement)
    }
    await user.keyboard('{Escape}')
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Pending decision' })).not.toBeInTheDocument()
    )
    expect(onClose).not.toHaveBeenCalled()
  })

  it('closes an open list first, then only the decision', async () => {
    const onClose = vi.fn()
    const user = userEvent.setup()
    renderWithAppProviders(
      <>
        <Drawer opened title='Actions' onClose={onClose}>
          <button type='button'>Plan</button>
        </Drawer>
        <CampaignTabletopDecisionDrawer
          connected
          encounter={tabletopGmEncounter}
          latestRoll={null}
          pending={contestCheck}
          skipped={null}
          submitting={false}
          viewer={player}
          onResolve={async () => resolved()}
        />
      </>
    )
    const modal = await dialog()
    await user.click(within(modal).getByRole('combobox', { name: 'Check' }))
    expect(await screen.findByRole('option', { name: 'Dexterity (Acrobatics)' })).toBeVisible()
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('option')).not.toBeInTheDocument())
    expect(modal).toBeVisible()

    await user.keyboard('{Escape}')
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Pending decision' })).not.toBeInTheDocument()
    )
    expect(onClose).not.toHaveBeenCalled()
  })
})
