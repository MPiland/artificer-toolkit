import type { FacetAuthored } from '@artificer-toolkit/shared/authored'
import type { EquipmentAuthored } from '@artificer-toolkit/shared/subjects/authored'
import {
  equipId,
  magicArmorModifiers
} from '@artificer-toolkit/source-data/srd/equipment/shared.js'
import { signetRing } from '@artificer-toolkit/source-data/srd/equipment/signet-ring.js'

/** What a Concentration save must meet, authored as the item's predicates. */
export type ConcentrationSaveCondition = { constraint?: 'INCLUDE' | 'EXCLUDE' } & (
  | { predicateCode: 'HOLDER_CONCENTRATION_COUNT'; min: number; max?: number }
  | { predicateCode: 'CONCENTRATION_DAMAGE_OVER'; over: number; perSpellLevel: number }
)

/** The restriction context "the saving throw is one made to keep Concentration", as it is authored. */
function concentrationSaveContext(id: string, order: number) {
  return {
    id,
    order,
    subject: 'CHARACTER' as const,
    conditions: [
      {
        id: `${id}:save`,
        order: 0,
        kind: 'PREDICATE' as const,
        constraint: 'INCLUDE' as const,
        predicateCode: 'CONCENTRATION_SAVE' as const
      }
    ]
  }
}

/** The one restriction of a saving throw modifier that applies to Concentration saves alone. */
export function concentrationSaveRestriction(id: string): FacetAuthored {
  return {
    id,
    groups: [
      { id: `${id}:group`, order: 0, contexts: [concentrationSaveContext(`${id}:context`, 0)] }
    ]
  }
}

/**
 * A worn item whose authored modifier gives the Constitution saves of Concentration `influence`
 * while every condition holds for the save being rolled.
 */
export function concentrationSaveItem(input: {
  number: number
  label: string
  influence: 'ADVANTAGE' | 'DISADVANTAGE'
  conditions: readonly ConcentrationSaveCondition[]
}): EquipmentAuthored {
  const id = (part: number) =>
    `c0c0a000-0000-4000-8${part.toString(16).padStart(3, '0')}-${input.number.toString(16).padStart(12, '0')}`
  return {
    ...signetRing,
    id: equipId(input.number),
    label: input.label,
    modifiers: magicArmorModifiers(equipId(input.number), 1).map((modifier) => ({
      ...modifier,
      valueDomainCode: 'SAVING_THROW_MODIFIER' as const,
      domain: { ability: 'CONSTITUTION' as const },
      modifierKind: 'ROLL_INFLUENCE' as const,
      payload: { influence: input.influence },
      // The save conditions join, not replace, the modifier's while-equipped requirement.
      restrictions: {
        ...modifier.restrictions,
        groups: modifier.restrictions.groups.map((group) => ({
          ...group,
          contexts: [
            ...group.contexts,
            concentrationSaveContext(id(1), 1),
            {
              id: id(3),
              order: 2,
              subject: 'EQUIPMENT' as const,
              authoringModeKind: 'ALL' as const,
              conditions: input.conditions.map((condition, order) => ({
                id: id(4 + order),
                order,
                kind: 'PREDICATE' as const,
                constraint: 'INCLUDE' as const,
                ...condition
              }))
            }
          ]
        }))
      }
    }))
  }
}
