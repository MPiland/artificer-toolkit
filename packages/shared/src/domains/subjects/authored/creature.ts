import type { AuthoredRecordStatus, CreatureCategoryCode, EquipmentSlotCode } from '#core'
import type {
  CapacityAuthored,
  CostAuthored,
  DetailAuthored,
  FeatureAuthored,
  ProficiencyGrantAuthored,
  SenseRangeAuthored,
  SpeedAuthored
} from '#authored'

/**
 * A Sense a Creature has: a System sense definition and its range, as a Character sense grant
 * resolves to. `qualifier` is the printed note after the range and never changes perception.
 */
export interface CreatureSenseAuthored {
  senseDefinitionId: string
  range: SenseRangeAuthored
  qualifier?: string
}

export interface CreatureMountProfile {
  mountType: 'CONTROLLED' | 'INDEPENDENT'
  capacity?: number
  riderCount?: number
  notes?: string
}

export interface CreatureCompanionProfile {
  bondType: 'FAMILIAR' | 'ANIMAL_COMPANION' | 'SUMMON'
  initiativeMode: 'USES_PC_INITIATIVE' | 'OWN_INITIATIVE'
  notes?: string
}

export interface CreatureNpcProfile {
  bonds?: string[]
  flaws?: string[]
  ideals?: string[]
  personalityTraits?: string[]
}

export interface CreatureEquipmentLoadoutEntry {
  id: string
  equipmentId: string
  quantity: number
  useState: EquipmentSlotCode
  attuned: boolean
  actionFeatureIds: string[]
}

export interface CreatureBaseAuthored {
  id: string
  label: string
  quote?: string
  description?: string
  status?: AuthoredRecordStatus
  details: DetailAuthored[]
  features: FeatureAuthored[]
  proficiencies: ProficiencyGrantAuthored[]
  userId: string
  systemId: string
  category: CreatureCategoryCode
  creatureTypeId?: string
  size?: string
  alignmentId?: string
  tags?: string[]

  speeds: SpeedAuthored[]
  cost?: CostAuthored
  carryingCapacity?: CapacityAuthored
  equipmentLoadout?: CreatureEquipmentLoadoutEntry[]
  logisticsNotes?: string[]
  mountProfile?: CreatureMountProfile
  companionProfile?: CreatureCompanionProfile
}

export interface CreatureAuthored extends CreatureBaseAuthored {
  creatureTypeId: string
  size: string

  abilityScores: Record<string, number>
  /** Armor class added to the loadout's armor formula; the Creature's armor class is computed. */
  naturalArmorBonus: number
  hitPoints: number
  /** The dice its hit points are the average of, such as `7d10 + 21`. */
  hitDice?: string

  senses: CreatureSenseAuthored[]
  passivePerception?: number
  challengeRatingId?: string
  /** The amount the author chose; set only when the challenge rating is worth more than one. */
  xp?: number
  npcProfile?: CreatureNpcProfile
}
