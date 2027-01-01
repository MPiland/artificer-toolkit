import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import {
  encounterCommandResultDtoSchema,
  type EncounterCommandResultDto,
  type EncounterEvidenceRollDto
} from '@artificer-toolkit/schema/api/encounters'
import { rollRecordDtoSchema } from '@artificer-toolkit/schema/api/rolls'
import { pendingEncounterRuleOccurrenceSummaryDtoSchema } from '@artificer-toolkit/schema/shared/encounterRuleOccurrence'
import { renderWithAppProviders } from '#test/renderWithAppProviders'
import { offeredRollModes } from '../../../test/offeredRollModes'
import { validated } from '../../../test/validatedFixture'
import { tabletopGmEncounter } from './CampaignTabletop.stories.fixtures'
import { CampaignTabletopEvidenceRollRow } from './CampaignTabletopEvidenceRollRow'

// jsdom has no WebGL. This canvas lets a test decide when the dice stop.
vi.mock('#app/components/dice/dice.utils', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#app/components/dice/dice.utils')>()),
  supportsWebGL: () => true
}))
vi.mock('#app/components/dice/DiceCanvas', () => ({
  default: ({
    onRollSettled,
    roll
  }: {
    onRollSettled: (rollId: string) => void
    roll?: { id: string }
  }) => (roll ? <button onClick={() => onRollSettled(roll.id)}>Stop the dice</button> : null)
}))

const occurrenceId = '77777777-7777-4777-8777-777777777790'
const pending = validated(pendingEncounterRuleOccurrenceSummaryDtoSchema)({
  kind: 'D20_EVIDENCE',
  occurrenceId,
  occurrenceVersion: 3,
  encounterVersion: tabletopGmEncounter.version,
  rollerActorId: null,
  request: {
    requestId: 'attack-roll',
    min: 1,
    max: 20,
    rollMode: 'NORMAL' as const,
    keep: 'FIRST' as const,
    rollModes: offeredRollModes,
    derivedRollModeReasons: []
  },
  allowedResponses: ['ENTER_DICE', 'SYSTEM_ROLL']
})

const evidence: EncounterEvidenceRollDto = {
  rollId: '77777777-7777-4777-8777-777777777801',
  occurrenceId,
  occurrenceVersion: 3,
  requestId: 'attack-roll',
  attempt: 1,
  faces: [17],
  value: 17,
  rollMode: 'NORMAL',
  keep: 'FIRST',
  derivedRollMode: 'NORMAL'
}

const rolledResult = validated(encounterCommandResultDtoSchema)({
  projection: tabletopGmEncounter,
  occurrence: null,
  evidenceRoll: evidence,
  failedSaveUseGone: null,
  roll: rollRecordDtoSchema.parse({
    id: evidence.rollId,
    normalizedExpression: '1d20',
    evidence: {
      terms: [{ count: 1, die: 20, rolls: [17], subtotal: 17 }],
      modifier: 0,
      mode: 'NORMAL',
      modeLabel: 'Normal',
      keep: 'FIRST',
      subtotal: 17,
      transform: { kind: 'NONE' },
      total: 17
    },
    characterId: null,
    characterLabel: 'Vault Warden',
    source: { kind: 'ATTACK', label: 'Attack' },
    ruleset: { systemId: 'system', code: 'dnd5e', version: '2014' },
    createdAt: '2026-12-29T12:00:00.000Z'
  })
})

it('keeps the result out of the row until the dice stop, even when the live table has it first', async () => {
  const user = userEvent.setup()
  const onSubmit = vi.fn()
  let answer: (result: EncounterCommandResultDto) => void = () => undefined
  const row = (latestRoll: EncounterEvidenceRollDto | null) => (
    <CampaignTabletopEvidenceRollRow
      disabled={false}
      latestRoll={latestRoll}
      pending={pending}
      onRoll={() => new Promise((resolve) => (answer = resolve))}
      onSubmit={onSubmit}
    />
  )
  const { rerender } = renderWithAppProviders(row(null))

  await user.click(await screen.findByRole('button', { name: 'Roll dice' }))
  rerender(row(evidence))
  expect(screen.getByLabelText('Die 1')).toHaveValue('')

  answer(rolledResult)
  const stopDice = await screen.findByRole('button', { name: 'Stop the dice' })
  expect(screen.getByLabelText('Die 1')).toHaveValue('')
  expect(screen.queryByText(/Rolled by the app/)).toBeNull()
  expect(screen.getByRole('button', { name: 'Submit roll' })).toBeDisabled()

  await user.click(stopDice)
  expect(screen.getByLabelText('Die 1')).toHaveValue('17')
  expect(screen.getByText('Rolled by the app · attempt 1')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Submit roll' }))
  expect(onSubmit).toHaveBeenCalledWith({
    kind: 'SYSTEM_ROLL',
    requestId: 'attack-roll',
    rollId: evidence.rollId
  })
})
