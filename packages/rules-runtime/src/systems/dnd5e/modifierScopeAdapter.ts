import type { ModifierScopeCapabilityAdapter } from '../../modifierScopeCapability.js'
import {
  foldDnd5eCreatureFeatureGrants,
  resolveDnd5eCreatureActiveBonuses
} from './creatureFeatureGrantFold.js'
import { DND5E_SYSTEM_ID } from './identity.js'
import {
  DND5E_CHARACTER_WIDE_TARGET,
  dnd5eAcceptedModifierApplicability,
  dnd5eModifierApplies,
  dnd5eSaveRequiresSourceSight
} from './modifierApplicability.js'

/** Encounter-only: the Creature fold stays out of the modules the Sheet loads (ADR 0042). */
export const dnd5eModifierScopeCapabilityAdapter = {
  gameSystemId: DND5E_SYSTEM_ID,
  appliesCharacterWide: (modifier) =>
    dnd5eModifierApplies(dnd5eAcceptedModifierApplicability(modifier), DND5E_CHARACTER_WIDE_TARGET),
  saveRequiresSourceSight: dnd5eSaveRequiresSourceSight,
  creatureFeatureModifiers: foldDnd5eCreatureFeatureGrants,
  creatureActiveBonuses: resolveDnd5eCreatureActiveBonuses
} as const satisfies ModifierScopeCapabilityAdapter
