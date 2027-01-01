import type { CharacterGrantFoldOutput } from '@artificer-toolkit/schema/api/characterGrantFoldRules'
import {
  type CharacterRulePolicyInput,
  type CharacterRulePolicyOutput,
  sortCharacterTargetDefenses
} from '@artificer-toolkit/schema/api/characterRules'

import { defenseKey, foldedGrant, foldGrantedDefenses } from '../../grantedDefenses.js'

export function evaluateDnd5eCharacterDefenses(
  input: CharacterRulePolicyInput,
  grantFold: CharacterGrantFoldOutput
): Pick<
  CharacterRulePolicyOutput,
  'defenses' | 'sourceDefenses' | 'conditionImmunityIds' | 'spellSchoolImmunityIds'
> {
  const granted = foldGrantedDefenses({
    grants: grantFold.modifiers.map(foldedGrant),
    holderState: {},
    describe: ({ source }) => ({ source })
  })
  const defenses = new Map<string, CharacterRulePolicyOutput['defenses'][number]>(
    granted.defenses.map((defense) => [defenseKey(defense), defense])
  )
  // A defense added by hand on the Sheet stands in for the same one from a grant.
  for (const { kind, damageTypeId, source } of input.defenseFacts.manualAdditions)
    defenses.set(defenseKey({ kind, damageTypeId }), { kind, damageTypeId, source })
  // The output is not parsed at run time, so it is built in its schema's canonical order.
  return {
    defenses: sortCharacterTargetDefenses([...defenses.values()]),
    sourceDefenses: granted.sourceDefenses,
    conditionImmunityIds: granted.conditionImmunityIds.sort(),
    spellSchoolImmunityIds: granted.spellSchoolImmunityIds.sort()
  }
}
