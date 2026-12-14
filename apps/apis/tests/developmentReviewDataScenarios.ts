import type { AutomationModeDto } from '@artificer-toolkit/schema/api/campaignSettings'
import type {
  ConfirmMoraleInputDto,
  MoraleSaveInputDto
} from '@artificer-toolkit/schema/api/encounters'
import type { AuthoredSubjectKind } from '@artificer-toolkit/schema/projections/identity'
import type { SceneDefinitionDto } from '@artificer-toolkit/schema/api/vttScenes'
import { acolyte } from '@artificer-toolkit/source-data/srd/backgrounds/acolyte.js'
import { wizard } from '@artificer-toolkit/source-data/srd/classes/wizard.js'
import { grappler } from '@artificer-toolkit/source-data/srd/feats/grappler.js'
import { dragonborn } from '@artificer-toolkit/source-data/srd/races/dragonborn.js'
import { acolyte as acolyteCreature } from '@artificer-toolkit/source-data/srd/creatures/acolyte.js'
import { balor } from '@artificer-toolkit/source-data/srd/creatures/balor.js'
import { goblin } from '@artificer-toolkit/source-data/srd/creatures/goblin.js'
import { ogre } from '@artificer-toolkit/source-data/srd/creatures/ogre.js'
import { wolf } from '@artificer-toolkit/source-data/srd/creatures/wolf.js'
import { SRD_DND5E_SPEED_FACTOR_INITIATIVE_POLICY_DEFINITION_ID } from '@artificer-toolkit/source-data/srd/initiativePolicies.js'
import { fireball } from '@artificer-toolkit/source-data/srd/spells/fireball.js'
import { holdPerson } from '@artificer-toolkit/source-data/srd/spells/hold-person.js'
import { shield } from '@artificer-toolkit/source-data/srd/spells/shield.js'
import { thunderwave } from '@artificer-toolkit/source-data/srd/spells/thunderwave.js'
import { sailingShip } from '@artificer-toolkit/source-data/srd/vehicles/sailing-ship.js'
import * as Equipment from '@artificer-toolkit/source-data/srd/equipment/shared.js'
import { shortswordPlus1 } from '@artificer-toolkit/source-data/srd/equipment/shortsword-plus-1.js'
import type { BaseEquipmentAuthoringInputDto } from '@artificer-toolkit/schema/subjects/equipment'

/**
 * Local-only review accounts. The seeded backend is the user's own Docker container, so these fixed
 * credentials guard nothing: they exist so a re-run signs in to the accounts a previous run made.
 */
export const REVIEW_PASSWORD = 'Review_Local_1!pass'

export type ReviewAccountSpec = { key: string; username: string; email?: string }

/** The sign-in email of a review account: its own, or the local default derived from its username. */
export function reviewAccountEmail(spec: ReviewAccountSpec): string {
  return spec.email ?? `${spec.username.toLowerCase()}@example.invalid`
}

export const REVIEW_GM: ReviewAccountSpec = { key: 'gm', username: 'Review_Gm_Rowan' }
export const REVIEW_PLAYERS: readonly ReviewAccountSpec[] = [
  { key: 'player1', username: 'Review_Pl_Aria' },
  { key: 'player2', username: 'Review_Pl_Bryn' },
  { key: 'player3', username: 'Review_Pl_Cade' }
]
/** Promoted to superadmin; joins no Campaign. */
export const REVIEW_ADMIN: ReviewAccountSpec = { key: 'admin', username: 'Review_Admin_Sol' }
/** Players outside every Campaign: strangers to apply to listings, fresh free-tier accounts, accounts to delete. */
export const REVIEW_SPARES: readonly ReviewAccountSpec[] = [
  { key: 'spare1', username: 'Review_Pl_Dara' },
  { key: 'spare2', username: 'Review_Pl_Eli' }
]
/**
 * The account Storybook backend stories sign in as (D221). Its email is spelled out because the
 * Storybook preview signs in with it.
 */
export const REVIEW_STORY_READER = {
  key: 'storyReader',
  username: 'Review_Story_Reader',
  email: 'review_story_reader@example.invalid'
} satisfies ReviewAccountSpec
/** Hosts the player Campaign the story reader joins; a separate account because the FREE tier hosts one Campaign. */
export const REVIEW_STORY_HOST = {
  key: 'storyHost',
  username: 'Review_Story_Host'
} satisfies ReviewAccountSpec

/** Hosts the open-fog Campaign the story reader joins; a third host because the FREE tier hosts one Campaign. */
export const REVIEW_STORY_OPEN_HOST = {
  key: 'storyOpenHost',
  username: 'Review_Story_Open_Host'
} satisfies ReviewAccountSpec

/** Hosts the Campaign whose GM has a Scene on show to the story reader; a fourth host for the same reason. */
export const REVIEW_STORY_SHOWING_HOST = {
  key: 'storyShowingHost',
  username: 'Review_Story_Showing_Host'
} satisfies ReviewAccountSpec

/** Hosts the Campaign whose Run waits on the story reader's forced-movement pick; a fifth host for the same reason. */
export const REVIEW_STORY_SHOVE_HOST = {
  key: 'storyShoveHost',
  username: 'Review_Story_Shove_Host'
} satisfies ReviewAccountSpec

/** Strangers to the story account: one applies to its listing and is invited, one it reports and blocks. */
export const REVIEW_STORY_PEER = {
  key: 'storyPeer',
  username: 'Review_Story_Peer'
} satisfies ReviewAccountSpec
export const REVIEW_STORY_BLOCKED = {
  key: 'storyBlocked',
  username: 'Review_Story_Blocked'
} satisfies ReviewAccountSpec

/** The marketing page's accounts: a GM who hosts the showcase Campaign and the two players whose Characters are in it. */
export const REVIEW_MARKETING_GM = {
  key: 'marketingGm',
  username: 'Marisol_Vega'
} satisfies ReviewAccountSpec
export const REVIEW_MARKETING_PLAYERS = [
  { key: 'marketingPlayer1', username: 'Tavi_Okoro' },
  { key: 'marketingPlayer2', username: 'Jules_Hartwell' }
] as const satisfies readonly ReviewAccountSpec[]

/** The accounts a backend story may sign in as; the reader is the default (D221). */
export const STORY_ACCOUNTS = {
  reader: REVIEW_STORY_READER,
  peer: REVIEW_STORY_PEER,
  /** The GM of the open-fog Campaign, which the reader plays in. */
  openHost: REVIEW_STORY_OPEN_HOST,
  admin: REVIEW_ADMIN,
  /** The marketing Campaign's GM and its caster's player (RELEASE-9). */
  marketingGm: REVIEW_MARKETING_GM,
  marketingCaster: REVIEW_MARKETING_PLAYERS[0],
  marketingFighter: REVIEW_MARKETING_PLAYERS[1]
} satisfies Record<string, ReviewAccountSpec>

export type StoryAccountKey = keyof typeof STORY_ACCOUNTS

/** The Social Hub state around the story Campaign, which the reader hosts: see seedStorySocial. */
export const STORY_SOCIAL = {
  applicationMessage: 'Our Rogue would love a seat at your table.',
  /** The peer's own Campaign, whose listing stays a draft. */
  peerTableName: 'Story Peer Table',
  reportDetails: 'Seeded report for the moderation queue.'
} as const

/** An owned record the story account copies from master content, at a fixed id its stories open. */
export type StoryRecordSpec = { subjectId: string; label: string }

/**
 * The owned records Storybook backend stories edit, per authored domain (D221). The story account
 * copies `masterId` into `ownedActive`, which it activates, and into `ownedDraft`, which it activates
 * and then edits again, so the draft waits on top of the active record.
 */
export const STORY_RECORDS = {
  background: {
    subjectKind: 'BACKGROUND',
    masterId: acolyte.id,
    ownedActive: { subjectId: '3f1c2d8e-5a47-4b19-8c02-6d1e0a7b9c41', label: 'Story Acolyte' },
    ownedDraft: { subjectId: '7a90e4b2-1c6d-4f38-9e15-2b8c4d7a0f63', label: 'Story Acolyte Draft' }
  },
  class: {
    subjectKind: 'CLASS',
    masterId: wizard.id,
    ownedActive: { subjectId: 'e27f03fd-6fb4-41fb-bb51-c52fa2c776a4', label: 'Story Wizard' },
    ownedDraft: { subjectId: 'f0920561-d812-474c-b6a9-3a777e4c77e7', label: 'Story Wizard Draft' }
  },
  creature: {
    subjectKind: 'CREATURE',
    masterId: acolyteCreature.id,
    ownedActive: { subjectId: '8a16ced6-023e-4453-93ff-948002be887e', label: 'Story Priest' },
    ownedDraft: { subjectId: '42aef54a-a60f-46e9-a5c3-cd6540f7b628', label: 'Story Priest Draft' }
  },
  equipment: {
    subjectKind: 'EQUIPMENT',
    masterId: shortswordPlus1.id,
    ownedActive: {
      subjectId: '449a42f5-21ab-4c40-a4c7-91f7a83917e4',
      label: 'Story Shortsword +1'
    },
    ownedDraft: {
      subjectId: '0760f32e-79e8-492a-9d11-df78532bb9c1',
      label: 'Story Shortsword +1 Draft'
    }
  },
  feat: {
    subjectKind: 'FEAT',
    masterId: grappler.id,
    ownedActive: { subjectId: '6b7dcc3d-d414-4016-ae7d-d6e134d15d41', label: 'Story Grappler' },
    ownedDraft: { subjectId: '06d83125-4d4a-40ee-8f3b-d255e0b0bb5d', label: 'Story Grappler Draft' }
  },
  race: {
    subjectKind: 'RACE',
    masterId: dragonborn.id,
    ownedActive: { subjectId: '196ef7af-30d4-4ee7-ab9a-9ed131101000', label: 'Story Dragonborn' },
    ownedDraft: {
      subjectId: 'eef6cec0-ee4b-4758-89a7-b2b54c26227d',
      label: 'Story Dragonborn Draft'
    }
  },
  spell: {
    subjectKind: 'SPELL',
    masterId: fireball.id,
    ownedActive: { subjectId: '5d2b7c19-8e40-4a6f-b3d1-0c9e2f4a7b85', label: 'Story Fireball' },
    ownedDraft: { subjectId: 'c4e81a06-3b9f-4d27-a5c8-7f1d0e2b6a94', label: 'Story Fireball Draft' }
  },
  vehicle: {
    subjectKind: 'VEHICLE',
    masterId: sailingShip.id,
    ownedActive: { subjectId: 'ae98637e-225d-4622-904b-9309bac10a0f', label: 'Story Sailing Ship' },
    ownedDraft: {
      subjectId: '3066cb80-a765-4ee5-b5f5-13cef9679281',
      label: 'Story Sailing Ship Draft'
    }
  }
} as const satisfies Record<
  string,
  {
    subjectKind: AuthoredSubjectKind
    masterId: string
    ownedActive: StoryRecordSpec
    ownedDraft: StoryRecordSpec
  }
>

/** What a story Campaign's seed needs: its Run's ids derive from slug. */
export type StoryCampaignSpec = {
  slug: string
  name: string
  blueprintName: string
  enemyLabel: string
  scene: {
    name: string
    allyLabel: string
    allyPosition: { x: number; y: number }
    enemyPosition: { x: number; y: number }
    board: ReviewBoard
  }
  playSettings: { normalCadenceDays: number; expectedDurationMinutes: number; quorum: number }
  /** Zones the GM places on the presented Scene once the Run is bound to it (MOVE-3.2). */
  zones: readonly StoryZoneSpec[]
  /** A second Scene the GM can show to players without presenting it (D87). */
  shownScene?: { name: string }
  /** What the GM does to the creature once the Run is presented: conditions and damage. */
  enemyState?: { conditionCodes: readonly string[]; currentHitPoints: number }
  /** The first creature's token sight, which the GM previews. */
  enemyVision?: NonNullable<SceneDefinitionDto['tokens'][number]['vision']>
  /** More creatures in the Run, in blueprint order after the first, each bound to its own token. */
  creatures?: readonly StoryCreatureSpec[]
  /**
   * The Shove Aside rule is on for the Run (set before START). The GM hands the creature at index
   * `shover` of `creatures` to the ally's player, who shoves the one at `target` with the Shove
   * option labelled `option` and wins the contest, so the Run waits on that player's pick of where
   * the target lands (D157).
   */
  shove?: { shover: number; target: number; option: string }
}

export type StoryCreatureSpec = {
  enemy:
    | { kind: 'CUSTOM'; label: string; maxHitPoints: number }
    | { kind: 'CREATURE'; sourceId: string }
  position: { x: number; y: number }
  /** The token's own label, where several creatures share a name. */
  tokenLabel?: string
  /** The token starts hidden from players. */
  hidden?: true
  /** Conditions the GM gives the creature once the Run is presented. */
  conditionCodes?: readonly string[]
  /**
   * The Morale rule is on for the Run (set before START), and the GM checks this creature for
   * `triggerKind` and confirms `disposition`. The creature must have a saving throw to roll.
   */
  morale?: {
    triggerKind: MoraleSaveInputDto['triggerKind']
    disposition: ConfirmMoraleInputDto['disposition']
  }
}

/** A circular zone placed at point; a spot DC conceals it from every player (MOVE-3.3). */
export type StoryZoneSpec = {
  label: string
  point: { x: number; y: number }
  radiusFeet: number
  spotDc?: { value: number; source: 'FLAT' }
}

/** A hazard in plain sight and a GM's hidden trap, placed in each story Campaign's Run. */
export const STORY_ZONES = [
  { label: 'Story Burning Oil', point: { x: 300, y: 450 }, radiusFeet: 10 },
  {
    label: 'Story Caltrops',
    point: { x: 200, y: 350 },
    radiusFeet: 10,
    spotDc: { value: 15, source: 'FLAT' }
  }
] as const satisfies readonly StoryZoneSpec[]

/** A fogged board split by a wall with a closed door, as the Sandbox review board is. */
const STORY_BOARD: ReviewBoard = {
  fogMode: 'PER_PLAYER',
  ambientIllumination: 'DIM',
  barriers: [
    {
      kind: 'WALL',
      a: { x: 400, y: 0 },
      b: { x: 400, y: 250 },
      blocksLight: true,
      blocksMovement: true
    },
    {
      kind: 'DOOR',
      a: { x: 400, y: 250 },
      b: { x: 400, y: 350 },
      blocksLightWhenClosed: true,
      blocksMovementWhenClosed: true,
      initialState: 'CLOSED',
      openAngleDegrees: 90
    },
    {
      kind: 'WALL',
      a: { x: 400, y: 350 },
      b: { x: 400, y: 600 },
      blocksLight: true,
      blocksMovement: true
    }
  ],
  lights: []
}

const astralTearId = '4f37fd9c-8671-422b-b504-cf55c48fdbd1'
const heldAstralTearId = 'b6a8d3e4-2c57-4b0e-9f1a-7d4c2e8a5b10'

/** The dense equipment structure the authoring and Sheet stories walk: an attack, its magic bonuses, charges and features that spend them. */
function astralTearPayload(id: string, label: string) {
  return {
    kind: 'EQUIPMENT',
    id,
    label,
    description:
      'This mighty blade belongs to the Astral Champion of Vedur. While attuned to it, its wielder can call it to hand from a special demiplane.',
    category: Equipment.EQUIPMENT_CATEGORY_CODE.WEAPON,
    attributes: [Equipment.EQUIPMENT_ATTRIBUTE.LIMITED_USE],
    properties: [
      Equipment.EQUIPMENT_PROPERTY_CODE.FINESSE,
      Equipment.EQUIPMENT_PROPERTY_CODE.LIGHT,
      Equipment.EQUIPMENT_PROPERTY_CODE.VEX
    ],
    effects: Equipment.meleeWeaponEffects(
      id,
      'RADIANT',
      '1d6',
      Equipment.EQUIPMENT_GRIP.ONE_HANDED
    ),
    modifiers: Equipment.meleeMagicWeaponModifiers(id, 1),
    charges: {
      id: '7912761e-3fe6-4dc4-8bd7-d0e59e0e69cd',
      resetKind: 'DAWN',
      limitKind: 'FIXED_AMOUNT',
      scalingKind: 'NONE',
      amount: 3
    },
    features: [
      {
        id: 'ec55fcfb-64b4-45f1-ae1c-93839b24881e',
        label: 'Warping Strike',
        description:
          'While holding the sword, you can expend 1 of its charges as part of making an attack with it. You can teleport to an unoccupied space you can see within 30 feet either before or after the attack. On a hit, the target also takes 4d6 force damage.',
        attributes: [Equipment.EQUIPMENT_ATTRIBUTE.LIMITED_USE],
        charges: {
          id: 'd0edc9c0-b0ff-4f4c-81c9-143fe15b3e25',
          limitKind: 'SOURCE_CHARGES',
          scalingKind: 'NONE',
          cost: 1
        },
        section: 'OTHER',
        order: 1
      },
      {
        id: 'ec2d2727-7fb0-40ad-9e40-9582da99ec1a',
        label: 'Spells',
        description:
          'While holding the sword, you can use an action to expend 1 of its charges to cast a 2nd-level or lower spell without expending a spell slot.',
        attributes: [Equipment.EQUIPMENT_ATTRIBUTE.LIMITED_USE],
        charges: {
          id: '9bd76c0f-aa76-4625-a799-6adb05df20cc',
          limitKind: 'SOURCE_CHARGES',
          scalingKind: 'NONE',
          cost: 1
        },
        section: 'ACTION',
        order: 2
      }
    ],
    cost: Equipment.gp(2000),
    weight: Equipment.lbs(2),
    requiresAttunement: true,
    rarityId: Equipment.RARITY_VERY_RARE,
    systemId: Equipment.SRD_SYSTEM_ID
  } satisfies BaseEquipmentAuthoringInputDto
}

/**
 * A homebrew weapon the story account authored from scratch and saved without activating (D221).
 * The save stamps the account, System and draft status.
 */
export const STORY_DRAFT_ONLY = {
  subjectKind: 'EQUIPMENT' as const,
  subjectId: astralTearId,
  label: 'The Astral Tear Awakened',
  payload: astralTearPayload(astralTearId, 'The Astral Tear Awakened')
}

/**
 * The same weapon, published, that the story Astral holder carries attuned and one charge spent
 * (PLATFORM-28.T6d). It is a separate record so the draft-only story keeps its never-activated state.
 */
export const STORY_HELD_EQUIPMENT = {
  subjectKind: 'EQUIPMENT' as const,
  subjectId: heldAstralTearId,
  label: 'Story Astral Tear',
  payload: astralTearPayload(heldAstralTearId, 'Story Astral Tear')
}

/**
 * The Sense definitions the story account authors for the System detail stories (D221), one per
 * state a definition reaches through product commands. Their ids are random, so stories find them by
 * label.
 */
export const STORY_DEFINITIONS = {
  fresh: { label: 'Story Keen Sight', description: 'A homebrew visual sense, not yet drafted.' },
  drafted: { label: 'Story Dim Sight', description: 'A homebrew visual sense with a saved draft.' },
  published: { label: 'Story Sharp Sight', description: 'A homebrew visual sense, published.' }
} as const
/**
 * The played Characters Storybook backend sheet stories read (PLATFORM-28.T6), owned by the story
 * account at fixed ids. `seedStoryData` builds each through the Builder commit; the stories open
 * them by id and find them by label.
 */
export const STORY_CHARACTERS = {
  fighter: { characterId: '823e1766-9a56-4d22-a512-4e655983c1fe', label: 'Story Fighter' },
  multiclass: { characterId: 'f1a6b1fc-d7f7-4942-bf6c-6c10e441c837', label: 'Story Multiclass' },
  caster: { characterId: 'ef327a5a-0c6f-44b2-8ccd-5548188c305a', label: 'Story Caster' },
  /** Carries STORY_HELD_EQUIPMENT attuned, with one of its three charges spent. */
  astralHolder: {
    characterId: '3c1d9e52-7a64-4f08-b2d6-91e5a0c7f843',
    label: 'Story Astral Holder'
  },
  /** A Fighter reopened in the Builder, so a draft waits on top of its active Sheet. */
  draftPending: {
    characterId: 'ef0fc5fd-ee78-4d0d-aa52-18d54f218548',
    label: 'Story Draft Pending'
  }
} as const

/** The leveled spells the story multiclass Wizard prepares: a first-level Wizard prepares two. */
export const STORY_PREPARED_SPELLS = ['Magic Missile', 'Burning Hands'] as const

/** The note the Spell inspector story reads on the story multiclass's Burning Hands. */
export const STORY_SPELL_NOTE = 'Cast from the spellbook, never from memory.'

/**
 * The Campaign Storybook backend stories open by name (D221), because its id is random: the story
 * account hosts it with play settings, one Encounter Blueprint whose Run is started, a loot table
 * on that Run's creature, and a presented Scene (a real map, scene.board's barriers and fog mode)
 * that the Run is bound to: the creature's token is bound to its actor and the ally token is the
 * story account's own. The FREE tier hosts one Campaign, so every story shares it.
 */
export const STORY_CAMPAIGN = {
  slug: 'story',
  name: 'Story Campaign',
  blueprintName: 'Story Encounter',
  /** The next Encounter the GM has prepared beside the started one; its Run is never started. */
  preparedBlueprintName: 'Story Next Encounter',
  enemyLabel: 'Story Cultist',
  scene: {
    name: 'Story Scene',
    allyLabel: 'Story Ally',
    allyPosition: { x: 100, y: 200 },
    enemyPosition: { x: 550, y: 250 },
    board: STORY_BOARD
  },
  playSettings: { normalCadenceDays: 14, expectedDurationMinutes: 240, quorum: 3 },
  zones: STORY_ZONES,
  shownScene: { name: 'Story Shown Scene' },
  enemyState: { conditionCodes: ['POISONED', 'FRIGHTENED'], currentHitPoints: 10 },
  lootTable: { name: 'Story pockets', coinAmount: 12 }
} as const satisfies StoryCampaignSpec & {
  preparedBlueprintName: string
  lootTable: { name: string; coinAmount: number }
}

/**
 * The Campaign the story reader plays in rather than hosts (D221): hosted by REVIEW_STORY_HOST, joined
 * through the invitation commands, with a started Run and a presented Scene whose ally token the reader controls.
 */
export const STORY_PLAYER_CAMPAIGN = {
  slug: 'story-player',
  name: 'Story Player Campaign',
  blueprintName: 'Story Player Encounter',
  enemyLabel: 'Story Player Cultist',
  scene: { ...STORY_CAMPAIGN.scene, name: 'Story Player Scene', allyLabel: 'Story Reader Hero' },
  playSettings: STORY_CAMPAIGN.playSettings,
  zones: STORY_ZONES
} as const satisfies StoryCampaignSpec

/**
 * The Campaign the story reader plays in on an open board (D221): hosted by REVIEW_STORY_OPEN_HOST, who
 * is also the GM the tabletop stories read as. Fog is off, so a player sees every token the GM has not
 * hidden. The Run has Morale on and holds a hurt, poisoned, frightened Warden with sight, a prone
 * Sentry, an unhurt Hound and two Balors, each carrying a Fire Aura, one of them on a hidden token.
 * The GM confirmed the visible Balor fled.
 */
export const STORY_OPEN_CAMPAIGN = {
  slug: 'story-open',
  name: 'Story Open Campaign',
  blueprintName: 'Story Open Encounter',
  enemyLabel: 'Vault Warden',
  scene: {
    name: 'Story Open Scene',
    allyLabel: 'Story Open Hero',
    allyPosition: { x: 100, y: 200 },
    enemyPosition: { x: 550, y: 250 },
    board: {
      fogMode: 'OFF',
      ambientIllumination: 'BRIGHT',
      barriers: [],
      lights: []
    }
  },
  playSettings: STORY_CAMPAIGN.playSettings,
  zones: [],
  enemyState: { conditionCodes: ['POISONED', 'FRIGHTENED'], currentHitPoints: 10 },
  enemyVision: {
    angleDegrees: 360,
    brightRange: 60,
    dimRange: 120,
    directionDegrees: 0,
    enabled: true
  },
  creatures: [
    {
      enemy: { kind: 'CUSTOM', label: 'Vault Sentry', maxHitPoints: 22 },
      position: { x: 700, y: 300 },
      conditionCodes: ['PRONE']
    },
    {
      enemy: { kind: 'CUSTOM', label: 'Vault Hound', maxHitPoints: 22 },
      position: { x: 650, y: 450 }
    },
    {
      enemy: { kind: 'CREATURE', sourceId: balor.id },
      tokenLabel: 'Balor in the Hall',
      position: { x: 250, y: 450 },
      morale: { triggerKind: 'INDIVIDUAL_SURPRISED', disposition: 'FLEE' }
    },
    {
      enemy: { kind: 'CREATURE', sourceId: balor.id },
      tokenLabel: 'Balor in the Dark',
      position: { x: 250, y: 100 },
      hidden: true
    }
  ]
} as const satisfies StoryCampaignSpec

/**
 * The Campaign the story reader plays in whose Run waits on the reader's pick of where a pushed
 * creature lands (D157): hosted by REVIEW_STORY_SHOVE_HOST on an open board. The GM hands the reader
 * a Wolf, which shoves the adjacent Goblin 5 feet aside and wins; the pick stays pending.
 */
export const STORY_SHOVE_CAMPAIGN = {
  slug: 'story-shove',
  name: 'Story Shove Campaign',
  blueprintName: 'Story Shove Encounter',
  enemyLabel: 'Story Shove Lookout',
  // A forced movement lands on whole squares, so every token on this board fills its squares.
  scene: {
    ...STORY_OPEN_CAMPAIGN.scene,
    name: 'Story Shove Scene',
    allyLabel: 'Story Shove Hero',
    allyPosition: { x: 125, y: 225 },
    enemyPosition: { x: 575, y: 275 }
  },
  playSettings: STORY_CAMPAIGN.playSettings,
  zones: [],
  creatures: [
    {
      enemy: { kind: 'CREATURE', sourceId: wolf.id },
      tokenLabel: 'Story Shoving Wolf',
      position: { x: 325, y: 325 }
    },
    {
      enemy: { kind: 'CREATURE', sourceId: goblin.id },
      tokenLabel: 'Story Shoved Goblin',
      position: { x: 375, y: 325 }
    }
  ],
  shove: { shover: 0, target: 1, option: 'Shove 5 feet aside' }
} as const satisfies StoryCampaignSpec

/**
 * The Campaign the story reader plays in whose GM is showing a Scene (D87), through the real showing
 * command: hosted by REVIEW_STORY_SHOWING_HOST, with no Run and no presented Scene, so the showing
 * covers nothing another story reads.
 */
export const STORY_SHOWING_CAMPAIGN = {
  name: 'Story Showing Campaign',
  shownScene: { name: 'Story Showing Scene' }
} as const

/** The last Session every review Campaign gets: its presence is what marks the Campaign finished. */
export const REVIEW_READY_TITLE = 'Review data ready'

type Point = { x: number; y: number }

export type ReviewSpell = { id: string; label: string }

/** A real map image a Scene is built on; token positions and sizes are in its pixels. */
export type ReviewMap = {
  /** A WebP file in `apps/web/src/marketing/assets/maps`, uploaded through the VTT_MAP path. */
  file: string
  width: number
  height: number
  /** Pixels per grid square. */
  cellSize: number
}

export type ReviewHero = {
  /** Names the Character in steps and derives its stable id. */
  slug: string
  label: string
  /** A fixed id a story can open the Character at; absent derives one from the Campaign and slug. */
  characterId?: string
  /** Names for the Character's copied content; absent keeps the fixture's id-suffixed copy names. */
  copyLabels?: Partial<Record<AuthoredSubjectKind, string>>
  /** Keeps the proficiencies the Class and Background grant outright; absent leaves the Character with none. */
  keepGrantedProficiencies?: true
  /** Index into the review players: who owns and controls the Character. */
  player: number
  position: Point
  /** A spell Character knows and prepares these; absent for a plain Fighter. */
  spells?: {
    list: readonly ReviewSpell[]
    slots: readonly { spellLevel: number; slotCount: number }[]
  }
}

export type ReviewCreature = {
  key: string
  sourceId: string
  position: Point
  /** Token width and height in grid squares (default 1). */
  squares?: number
  /** The token starts hidden from players. */
  hidden?: true
}

/** Scene entity ids are minted per run, as token ids are. */
type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never

export type ReviewBoard = {
  fogMode: SceneDefinitionDto['fogMode']
  ambientIllumination: SceneDefinitionDto['ambientIllumination']
  barriers: readonly WithoutId<SceneDefinitionDto['barriers'][number]>[]
  lights: readonly WithoutId<SceneDefinitionDto['lights'][number]>[]
}

export type ReviewPlay = {
  automationMode: AutomationModeDto
  /** Null is the System's standard initiative. */
  initiativePolicyDefinitionId: string | null
}

/** A player sees only explored tokens (D87); the open board shows everything. */
const OPEN_BOARD: ReviewBoard = {
  fogMode: 'OFF',
  ambientIllumination: 'BRIGHT',
  barriers: [],
  lights: []
}

const ASSISTED_SPEED_FACTOR: ReviewPlay = {
  automationMode: 'ASSISTED',
  initiativePolicyDefinitionId: SRD_DND5E_SPEED_FACTOR_INITIATIVE_POLICY_DEFINITION_ID
}

export type ReviewStep =
  | {
      /** A hero slug or creature key. */
      actor: string
      /** Start of the action choice's label; absent picks the actor's first attack. */
      action?: string
      target: string
      /** The d20 every roll of this step shows (default 14). */
      d20?: number
    }
  | { actor: string; advance: true }

export type ReviewScenario = {
  campaign: string
  /** The Social listing's pitch; absent keeps the review table's placeholder. */
  listingSummary?: string
  play: ReviewPlay
  board: ReviewBoard
  /** The Scene's map; absent builds the 800x600 board of 50 px squares on a generated colour. */
  map?: ReviewMap
  heroes: readonly ReviewHero[]
  creatures: readonly ReviewCreature[]
  steps: readonly ReviewStep[]
}

export const REVIEW_SCENARIOS: readonly ReviewScenario[] = [
  {
    campaign: 'Review: Party in the Field',
    play: ASSISTED_SPEED_FACTOR,
    board: OPEN_BOARD,
    heroes: [
      { slug: 'aria', label: 'Aria', player: 0, position: { x: 100, y: 100 } },
      { slug: 'bryn', label: 'Bryn', player: 1, position: { x: 100, y: 250 } },
      { slug: 'cade', label: 'Cade', player: 2, position: { x: 100, y: 400 } }
    ],
    creatures: [
      { key: 'wolf', sourceId: wolf.id, position: { x: 150, y: 100 } },
      { key: 'goblin', sourceId: goblin.id, position: { x: 150, y: 250 } }
    ],
    steps: [
      { actor: 'aria', target: 'wolf' },
      { actor: 'aria', advance: true },
      { actor: 'bryn', target: 'goblin' },
      { actor: 'bryn', advance: true },
      { actor: 'cade', advance: true },
      { actor: 'wolf', target: 'aria' },
      { actor: 'wolf', advance: true },
      { actor: 'goblin', target: 'bryn' },
      { actor: 'goblin', advance: true }
    ]
  },
  {
    campaign: 'Review: Shield and Hold',
    play: ASSISTED_SPEED_FACTOR,
    board: OPEN_BOARD,
    heroes: [
      {
        slug: 'ember',
        label: 'Ember',
        player: 0,
        position: { x: 100, y: 100 },
        spells: {
          list: [shield, holdPerson],
          slots: [
            { spellLevel: 1, slotCount: 4 },
            { spellLevel: 2, slotCount: 2 }
          ]
        }
      }
    ],
    creatures: [
      { key: 'wolf', sourceId: wolf.id, position: { x: 150, y: 100 } },
      { key: 'goblin', sourceId: goblin.id, position: { x: 250, y: 100 } }
    ],
    steps: [
      // A failed save: the goblin is paralyzed and Ember concentrates on the spell.
      { actor: 'ember', action: 'Hold Person', target: 'goblin', d20: 3 },
      { actor: 'ember', advance: true },
      // The wolf's bite raises Ember's Shield reaction, which the room asks Ember's player for.
      { actor: 'wolf', target: 'ember', d20: 12 },
      { actor: 'wolf', advance: true }
    ]
  },
  {
    campaign: 'Review: Fire and Thunder',
    play: ASSISTED_SPEED_FACTOR,
    board: OPEN_BOARD,
    heroes: [
      {
        slug: 'pyra',
        label: 'Pyra',
        player: 1,
        position: { x: 100, y: 100 },
        spells: {
          list: [fireball, thunderwave],
          slots: [
            { spellLevel: 1, slotCount: 2 },
            { spellLevel: 3, slotCount: 2 }
          ]
        }
      }
    ],
    creatures: [
      { key: 'wolf', sourceId: wolf.id, position: { x: 150, y: 100 } },
      { key: 'goblin1', sourceId: goblin.id, position: { x: 400, y: 100 } },
      { key: 'goblin2', sourceId: goblin.id, position: { x: 450, y: 100 } },
      { key: 'goblin3', sourceId: goblin.id, position: { x: 400, y: 150 } }
    ],
    steps: [
      // A point area: all three goblins fail their saves.
      { actor: 'pyra', action: 'Fireball', target: 'goblin1', d20: 4 },
      { actor: 'pyra', advance: true },
      // Everyone else's turn passes, so the round wraps and Pyra has an action again.
      { actor: 'wolf', advance: true },
      { actor: 'goblin1', advance: true },
      { actor: 'goblin2', advance: true },
      { actor: 'goblin3', advance: true },
      // A directed area from Pyra's side catches the adjacent wolf.
      { actor: 'pyra', action: 'Thunderwave', target: 'wolf', d20: 4 },
      { actor: 'pyra', advance: true }
    ]
  },
  {
    // A dim, fogged board split by a wall with a closed door: the party starts in the west room,
    // a lit east room holds a Large Ogre and two hidden creatures. Started, nobody has acted.
    campaign: 'Review: Sandbox',
    play: { automationMode: 'MANUAL', initiativePolicyDefinitionId: null },
    board: {
      fogMode: 'PER_PLAYER',
      ambientIllumination: 'DIM',
      barriers: [
        {
          kind: 'WALL',
          a: { x: 400, y: 0 },
          b: { x: 400, y: 250 },
          blocksLight: true,
          blocksMovement: true
        },
        {
          kind: 'DOOR',
          a: { x: 400, y: 250 },
          b: { x: 400, y: 350 },
          blocksLightWhenClosed: true,
          blocksMovementWhenClosed: true,
          initialState: 'CLOSED',
          openAngleDegrees: 90
        },
        {
          kind: 'WALL',
          a: { x: 400, y: 350 },
          b: { x: 400, y: 600 },
          blocksLight: true,
          blocksMovement: true
        },
        // Rubble across the west room: double movement cost.
        { kind: 'TERRAIN', a: { x: 200, y: 400 }, b: { x: 200, y: 600 }, movementCostMultiplier: 2 }
      ],
      lights: [
        {
          kind: 'POINT',
          position: { x: 600, y: 300 },
          brightRadius: 100,
          dimRadius: 200,
          color: '#ffcc66',
          intensity: 0.8
        }
      ]
    },
    heroes: [
      { slug: 'iris', label: 'Iris', player: 0, position: { x: 100, y: 200 } },
      { slug: 'juno', label: 'Juno', player: 1, position: { x: 100, y: 300 } },
      { slug: 'kit', label: 'Kit', player: 2, position: { x: 100, y: 400 } }
    ],
    creatures: [
      { key: 'ogre', sourceId: ogre.id, position: { x: 550, y: 250 }, squares: 2 },
      { key: 'goblin', sourceId: goblin.id, position: { x: 700, y: 100 }, hidden: true },
      { key: 'wolf', sourceId: wolf.id, position: { x: 700, y: 500 }, hidden: true }
    ],
    steps: []
  }
]

/** The marketing GM's own homebrew spell, a copy of Fireball under its own name (RELEASE-9). */
export const MARKETING_HOMEBREW_SPELL = {
  masterId: fireball.id,
  subjectId: 'e7a2c5b1-4d68-4f90-8b13-2a6c9d0e5f47',
  label: 'Emberburst'
} as const

/** The shared notes of the marketing Campaign: what the table has learned on the road so far. */
export const MARKETING_NOTES = [
  {
    category: 'GENERAL',
    title: 'Where we left off',
    content:
      '<p>The party reached the stream crossing. A wolf guards the bank and three goblins wait on the far side. The toll keeper has not been seen since the ambush.</p>'
  },
  {
    category: 'PEOPLE',
    title: 'Old Maren, the ferrywoman',
    content:
      '<p>Knows the road better than anyone. She will talk about the wolf, but only once somebody pays the toll.</p>'
  },
  {
    category: 'PLACES',
    title: 'The toll house',
    content:
      '<p>Burned out at the stream crossing. The goblins camp in its cellar, and the road north runs past it.</p>'
  }
] as const

/** The marketing Campaign's table chat, in order: the GM is `gm`, the players are indexes of `REVIEW_MARKETING_PLAYERS`. */
export const MARKETING_CHAT = [
  {
    author: 'gm',
    body: 'Emberburst scorched the nearest goblin. Two more are still across the stream.'
  },
  { author: 0, body: 'Nice. Jules, can you hold the wolf while I line up another?' },
  { author: 1, body: 'On it. I am holding the line at the stream.' }
] as const

/**
 * The scenario the marketing captures read (RELEASE-9): a party on the forest clearing, a wolf and
 * three goblins across the stream, the Encounter started and presented to the room. Ember casts
 * Fireball at the goblins and Bryn strikes the wolf, so the log shows both rules resolving.
 * Positions are pixels of the 1536x1024 map, which holds 64 px squares.
 */
export const MARKETING_SCENARIO = {
  campaign: 'The Ashen Road',
  listingSummary:
    'A road of goblin ambushes and old wolf-lore, played online. Homebrew is welcome: bring your own spells and we will build them into the table.',
  play: ASSISTED_SPEED_FACTOR,
  board: OPEN_BOARD,
  map: {
    file: 'forest-clearing.webp',
    width: 1536,
    height: 1024,
    cellSize: 64
  },
  heroes: [
    {
      slug: 'ember',
      label: 'Ember',
      characterId: '5b6f0c1e-8d2a-4e37-9a41-3c7d1f0b2e85',
      copyLabels: {
        EQUIPMENT: 'Backpack',
        RACE: 'Human',
        BACKGROUND: 'Acolyte',
        CLASS: 'Emberwright'
      },
      keepGrantedProficiencies: true,
      player: 0,
      position: { x: 256, y: 448 },
      spells: {
        // A first-level caster prepares two spells (the fixture's Intelligence 12).
        // Emberburst is the GM's homebrew spell, which Ember's player carries as her own copy.
        list: [shield, { id: fireball.id, label: MARKETING_HOMEBREW_SPELL.label }],
        slots: [
          { spellLevel: 1, slotCount: 4 },
          { spellLevel: 2, slotCount: 2 },
          { spellLevel: 3, slotCount: 2 }
        ]
      }
    },
    {
      slug: 'bryn',
      label: 'Bryn',
      characterId: '9d3a7e24-1c58-4b06-a7f2-6e0b45c18d93',
      copyLabels: {
        EQUIPMENT: 'Backpack',
        RACE: 'Human',
        BACKGROUND: 'Acolyte',
        CLASS: 'Fighter'
      },
      keepGrantedProficiencies: true,
      player: 1,
      // One square from the wolf, so the melee strike is in reach.
      position: { x: 640, y: 448 }
    }
  ],
  creatures: [
    { key: 'wolf', sourceId: wolf.id, position: { x: 704, y: 448 } },
    { key: 'goblin1', sourceId: goblin.id, position: { x: 1152, y: 384 } },
    // Beyond the Fireball's 20-foot radius around the first goblin, so two goblins stay standing.
    { key: 'goblin2', sourceId: goblin.id, position: { x: 1408, y: 704 } },
    { key: 'goblin3', sourceId: goblin.id, position: { x: 1088, y: 704 } }
  ],
  steps: [
    { actor: 'ember', action: MARKETING_HOMEBREW_SPELL.label, target: 'goblin1', d20: 4 },
    { actor: 'ember', advance: true },
    { actor: 'bryn', target: 'wolf' },
    { actor: 'bryn', advance: true }
  ]
} as const satisfies ReviewScenario

/** The review Campaigns of one managed tester set; set 0 is the local data and keeps its names. */
export function reviewScenariosForSet(set: number): readonly ReviewScenario[] {
  if (set === 0) return REVIEW_SCENARIOS
  return REVIEW_SCENARIOS.map((scenario) => ({
    ...scenario,
    campaign: `${scenario.campaign} (set ${set})`
  }))
}
