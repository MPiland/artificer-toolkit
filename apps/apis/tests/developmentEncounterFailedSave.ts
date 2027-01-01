import assert from 'node:assert/strict'
import type {
  EncounterCommandResultDto,
  ResolveRuleOccurrenceInputDto
} from '@artificer-toolkit/schema/api/encounters'
import { api } from '../convex/_generated/api.js'
import { startPlayerEncounterJourney } from './developmentEncounterPlayerJourney'

export type EncounterFailedSaveBrowserFixture = {
  scene: { id: string; name: string }
  hero: { label: string }
}

/** Everything the player does in their own browser while the GM watches in theirs. */
export type EncounterFailedSaveBrowserControls = {
  /** The player sets the modal aside, brings it back and spends Iron Will. */
  spendIronWill: () => Promise<{
    command: ResolveRuleOccurrenceInputDto
    result: EncounterCommandResultDto
  }>
}

export type EncounterFailedSaveBrowserRunner = (
  fixture: EncounterFailedSaveBrowserFixture,
  verify: (controls: EncounterFailedSaveBrowserControls) => Promise<void>
) => Promise<void>

/**
 * RULES-9: a Wolf's Bite hits a Character with a homebrew Iron Will, whose natural 1 fails the Strength
 * save (owner stand-ins). The player turns it into a success in their own browser: the Character stays
 * on its feet, and the use comes off its Sheet.
 */
export async function verifyEncounterFailedSave({
  browser,
  ...journey
}: Omit<Parameters<typeof startPlayerEncounterJourney>[0], 'name' | 'creatureX'> & {
  browser: EncounterFailedSaveBrowserRunner
}) {
  const { hero, scene, readProjection, creatureAttacksHero, settle } =
    await startPlayerEncounterJourney({
      ...journey,
      name: 'Failed save',
      // The Wolf stands one square from the Character: inside its 5 feet of reach.
      creatureX: 150
    })
  const conditions = async () =>
    (await readProjection()).actors.find((actor) => actor.id === hero.id)?.conditions
  const ironWill = async () => {
    await journey.checkpoint()
    const sheet = await journey.player.query(api.characters.sheet.get, { id: journey.characterId })
    return sheet?.resources.items.find(({ label }) => label === 'Iron Will')
  }
  const before = await conditions()
  assert.equal((await ironWill())?.used, 0, 'Iron Will starts unspent.')

  const bite = await creatureAttacksHero('Bite')
  await settle(bite, (rollerActorId) => (rollerActorId === hero.id ? 1 : 19), 'FAILED_SAVE_CHOICE')
  assert.deepEqual(await conditions(), before, 'Nothing lands while the choice waits.')

  await browser({ scene, hero: { label: hero.label } }, async (controls) => {
    const answer = await controls.spendIronWill()
    assert.equal(answer.command.resolution.kind, 'OPTION')
    assert.equal(answer.result.occurrence?.status, 'COMPLETE')
    assert.deepEqual(await conditions(), before, 'The turned save knocks no one prone.')
    assert.equal((await ironWill())?.used, 1, 'Iron Will is spent on the Sheet.')
  })
}
