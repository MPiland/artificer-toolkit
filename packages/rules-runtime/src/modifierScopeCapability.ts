import type {
  CharacterGrantFoldModifier,
  CharacterGrantFoldOutput
} from '@artificer-toolkit/schema/api/characterGrantFoldRules'
import type { ActiveRuleEffectRecord } from '@artificer-toolkit/schema/projections/activeRuleEffectPersistence'
import type { CreatureAuthored } from '@artificer-toolkit/shared/subjects/authored'
import type { AttackKind } from '@artificer-toolkit/schema/shared/enums'

import type { CreatureArmorClassEquipment } from './armorClassCapability.js'

/**
 * The flat bonuses and penalties a Creature's Active Effects give its rolls. Rolled dice, roll modes,
 * armor class, speeds, skill bonuses and the hit point maximum are read from the effects by their
 * own readers, so none of them is counted here.
 */
export interface CreatureActiveBonuses {
  savingThrow(abilityCode: string): number
  /** A check that names no ability takes only the bonuses to every check. */
  abilityCheck(abilityCode: string | null): number
  /** One attack: made with `loadoutEntryId` of `equipment` when a weapon is bound to it. */
  attack(input: {
    attackKind: AttackKind
    attackAbility: string | null
    activation: string | null
    grip: 'ONE_HANDED' | 'TWO_HANDED' | null
    equipment: readonly CreatureArmorClassEquipment[]
    loadoutEntryId: string | null
  }): { attack: number; damage: number }
}

/** Where a System applies a folded modifier. */
export interface ModifierScopeCapabilityAdapter {
  readonly gameSystemId: string
  /** Whether it applies Character-wide, evaluating no source, item or spell. */
  appliesCharacterWide(modifier: CharacterGrantFoldOutput['modifiers'][number]): boolean
  /** Whether a saving-throw grant holds only while the saver sees the effect's source (D100). */
  saveRequiresSourceSight(
    modifier: Pick<CharacterGrantFoldModifier, 'valueDomainCode' | 'domain'>
  ): boolean
  /** A Creature's feature modifiers folded as a Character's are, with the Creature as holder. */
  creatureFeatureModifiers(
    creature: Pick<CreatureAuthored, 'id' | 'systemId' | 'abilityScores' | 'features'> & {
      size: string | null
    }
  ): CharacterGrantFoldOutput['modifiers']
  /**
   * A Creature's Active Effect grants folded with the grant fold Characters use and read by the
   * Character's own readers, so scope, domain, restrictions and bound items decide the same way.
   */
  creatureActiveBonuses(input: {
    abilityScores: Readonly<Record<string, number>>
    effects: readonly Pick<ActiveRuleEffectRecord, 'id' | 'definition'>[]
  }): CreatureActiveBonuses
}
