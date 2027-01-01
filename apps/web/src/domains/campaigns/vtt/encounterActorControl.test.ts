import { describe, expect, it } from 'vitest'
import {
  createTabletopCampaign,
  tabletopCurrentUserId,
  tabletopPlayerEncounter
} from './CampaignTabletop.stories.fixtures'
import { answersForEncounterActor, isEncounterActorMine } from './encounterActorControl'

const { actors } = tabletopPlayerEncounter
const [character, creature] = actors

describe('isEncounterActorMine', () => {
  it('gives the GM every actor', () => {
    expect(
      isEncounterActorMine(createTabletopCampaign('OWNER'), tabletopCurrentUserId, creature, actors)
    ).toBe(true)
  })

  it('gives a player their assigned Character and actors granted to them only', () => {
    const player = createTabletopCampaign('PLAYER')
    expect(isEncounterActorMine(player, tabletopCurrentUserId, character, actors)).toBe(true)
    expect(isEncounterActorMine(player, tabletopCurrentUserId, creature, actors)).toBe(false)
    expect(
      isEncounterActorMine(
        player,
        tabletopCurrentUserId,
        {
          ...creature,
          controllerUserIds: [tabletopCurrentUserId]
        },
        actors
      )
    ).toBe(true)
    expect(
      isEncounterActorMine(
        { ...player, activeCharacter: null },
        tabletopCurrentUserId,
        character,
        actors
      )
    ).toBe(false)
  })

  it('gives a player the summon owned, through the chain, by an actor they control', () => {
    const player = createTabletopCampaign('PLAYER')
    const summon = { ...creature, id: 'summon', owner: { ownerActorId: character.id } }
    const nested = { ...creature, id: 'nested', owner: { ownerActorId: summon.id } }
    const chain = [...actors, summon, nested]
    expect(isEncounterActorMine(player, tabletopCurrentUserId, summon, chain)).toBe(true)
    expect(isEncounterActorMine(player, tabletopCurrentUserId, nested, chain)).toBe(true)
    expect(isEncounterActorMine(player, tabletopCurrentUserId, summon, [summon])).toBe(false)
    expect(
      isEncounterActorMine(
        { ...player, activeCharacter: null },
        tabletopCurrentUserId,
        summon,
        chain
      )
    ).toBe(false)
  })
})

describe('answersForEncounterActor', () => {
  const gm = createTabletopCampaign('OWNER')
  const player = createTabletopCampaign('PLAYER')
  const playerMember = {
    ...gm.memberships[0]!,
    userId: '12121212-1212-4121-8121-121212121299',
    activeCharacter: player.activeCharacter,
    benchedCharacters: []
  }
  const table = { ...gm, memberships: [...gm.memberships, playerMember] }

  it('leaves a Character and a granted creature to their player, and asks the GM for the rest', () => {
    const answers = (actor: Parameters<typeof answersForEncounterActor>[2]) =>
      answersForEncounterActor(table, tabletopCurrentUserId, actor, actors)
    expect(answers(creature)).toBe(true)
    expect(answers(character)).toBe(false)
    expect(answers({ ...creature, controllerUserIds: [playerMember.userId] })).toBe(false)
    expect(answers({ ...creature, owner: { ownerActorId: character.id } })).toBe(false)
  })

  it('asks a player only for the actors they act for', () => {
    expect(answersForEncounterActor(player, tabletopCurrentUserId, character, actors)).toBe(true)
    expect(answersForEncounterActor(player, tabletopCurrentUserId, creature, actors)).toBe(false)
  })
})
