import assert from 'node:assert/strict'
import type { ConvexHttpClient } from 'convex/browser'
import {
  type EncounterCommandResultDto,
  type ResolveRuleOccurrenceInputDto
} from '@artificer-toolkit/schema/api/encounters'
import { api } from '../convex/_generated/api.js'
import type { DevelopmentClient } from './developmentClient'
import { startPlayerEncounterJourney } from './developmentEncounterPlayerJourney'

export type EncounterGiantKillerBrowserFixture = {
  scene: { id: string; name: string }
  ogre: { label: string }
}

/** Everything the player does in their own browser; the Ogre's turn and the dice stand in through the owner's API. */
export type EncounterGiantKillerBrowserControls = {
  /** The drawer offers the reaction; the player picks the first Giant Killer option. */
  useReaction: () => Promise<{
    command: ResolveRuleOccurrenceInputDto
    result: EncounterCommandResultDto
  }>
}

export type EncounterGiantKillerBrowserRunner = (
  fixture: EncounterGiantKillerBrowserFixture,
  verify: (controls: EncounterGiantKillerBrowserControls) => Promise<void>
) => Promise<void>

/**
 * A Hunter with Giant Killer stands beside a Large Ogre. The Ogre's Greatclub hits the Hunter (owner
 * stand-in), which raises the Hunter's reaction offer (D219). The player answers it in the decision
 * drawer, the reaction attack runs in the same command, and it lands on the Ogre.
 */
export async function verifyEncounterGiantKiller({
  owner,
  player,
  campaignId,
  characterId,
  playerUserId,
  creatureSourceId,
  spellSubjectIds,
  classId,
  initiativePolicyDefinitionId,
  initiativePolicyCatalogueId,
  checkpoint,
  browser
}: {
  owner: DevelopmentClient & Pick<ConvexHttpClient, 'action'>
  player: DevelopmentClient
  campaignId: string
  characterId: string
  playerUserId: string
  creatureSourceId: string
  spellSubjectIds: readonly string[]
  classId: string
  initiativePolicyDefinitionId: string
  initiativePolicyCatalogueId: string
  /** Publishes what the room holds to Convex: a running table saves only at save points (D90). */
  checkpoint: () => Promise<void>
  browser: EncounterGiantKillerBrowserRunner
}) {
  const { encounterId, hero, creature, scene, readProjection, creatureAttacksHero, settle } =
    await startPlayerEncounterJourney({
      name: 'Giant Killer',
      owner,
      player,
      campaignId,
      characterId,
      playerUserId,
      creatureSourceId,
      // The Ogre stands one square from the Character: inside its 5 feet of reach.
      creatureX: 150,
      spellSubjectIds,
      classId,
      initiativePolicyDefinitionId,
      initiativePolicyCatalogueId,
      checkpoint
    })
  const hitPoints = async (actorId: string) =>
    (await readProjection()).actors.find((actor) => actor.id === actorId)?.currentHitPoints

  const ogreFull = (await hitPoints(creature.id)) ?? 0
  const heroFull = (await hitPoints(hero.id)) ?? 0
  const attack = await creatureAttacksHero('Greatclub')
  // The Ogre's d20 shows a hit; the room then raises the Hunter's reaction offer as the pending decision.
  await settle(attack, 19, 'REACTION_OFFER')
  await checkpoint()
  const offer = await owner.query(api.encounters.pendingReads.pendingRuleOccurrence, {
    encounterId
  })
  assert.equal(offer?.kind, 'REACTION_OFFER', 'The hit raises the offer.')
  assert.ok(((await hitPoints(hero.id)) ?? 0) < heroFull, 'The Greatclub hit the Hunter.')
  assert.equal(await hitPoints(creature.id), ogreFull, 'The Ogre is unhurt before the answer.')

  await browser({ scene, ogre: { label: creature.label } }, async (controls) => {
    const answer = await controls.useReaction()
    assert.equal(answer.command.type, 'RESOLVE_RULE_OCCURRENCE')
    assert.equal(answer.command.resolution.kind, 'OPTION')
    // The chosen reaction attack is the Hunter's: its d20 and damage dice are entered as the owner.
    const settled = await settle(answer.result, 19)
    assert.equal(settled.occurrence?.status, 'COMPLETE')
    assert.ok(((await hitPoints(creature.id)) ?? 0) < ogreFull, 'Giant Killer hurt the Ogre.')
  })
}
