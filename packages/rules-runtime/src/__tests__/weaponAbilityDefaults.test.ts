import { describe, expect, it } from 'vitest'

import type { CompiledModifierGrant } from '@artificer-toolkit/shared/compilers'
import { EQUIPMENT_CATEGORY_CODE } from '@artificer-toolkit/shared/core'
import {
  compileResolvedEquipment,
  resolveEquipmentAuthored
} from '@artificer-toolkit/shared/subjects/compilers'
import { srdEquipment } from '@artificer-toolkit/source-data/srd/equipment/index.js'

import { equipmentModifierCapabilityRegistry } from '../platformPolicyModules.js'
import { DND5E_SYSTEM_ID } from '../systems/dnd5e/identity.js'

const { withDefaultModifiers } = equipmentModifierCapabilityRegistry.require(DND5E_SYSTEM_ID)

const documents = new Map(srdEquipment.map((document) => [document.id, document]))
const items = srdEquipment.map((document) =>
  compileResolvedEquipment(resolveEquipmentAuthored(document, (id) => documents.get(id)))
)

/** The ability grants among `modifiers`, without the ids and order that differ by author. */
const abilityGrants = (modifiers: readonly CompiledModifierGrant[] = []) =>
  modifiers
    .filter(({ modifierKind }) => modifierKind.endsWith('ABILITY_MODIFIER_BONUS'))
    .map((modifier) =>
      JSON.stringify(modifier, (key, value: unknown) =>
        key === 'id' || key === 'order' ? undefined : value
      )
    )
    .sort()

describe('the default ability of a weapon’s attacks', () => {
  it('adds nothing to any SRD item, since each authors its own', () => {
    const changed = items.filter((item) => {
      const completed = withDefaultModifiers(item)
      return JSON.stringify(completed) !== JSON.stringify(item)
    })
    expect(changed.map(({ label }) => label)).toEqual([])
  })

  it('is the ability every SRD weapon authors, except ranged weapons that use Strength', () => {
    const weapons = items.filter(
      (item) =>
        item.category === EQUIPMENT_CATEGORY_CODE.WEAPON &&
        item.effects?.some(
          ({ invocation }) =>
            invocation.kind === 'ACTION' && invocation.triggerCode.endsWith('_WEAPON_ATTACK')
        )
    )
    expect(weapons.length).toBeGreaterThan(30)
    const different = weapons.filter((weapon) => {
      const { modifiers } = withDefaultModifiers({ ...weapon, modifiers: undefined })
      return abilityGrants(modifiers).join() !== abilityGrants(weapon.modifiers).join()
    })
    // These ranged weapons author Strength, which the default never replaces.
    expect(different.map(({ label }) => label).sort()).toEqual([
      'Net',
      'Net +1',
      'Net +2',
      'Net +3',
      'Storm Giant Rock'
    ])
  })

  it('gives every grant its own id, and the same ids each time', () => {
    const dagger = items.find(({ label }) => label === 'Dagger')!
    const complete = () => withDefaultModifiers({ ...dagger, modifiers: undefined })
    const ids = (complete().modifiers ?? []).map(({ id }) => id)
    expect(ids.length).toBeGreaterThan(4)
    expect(new Set(ids).size).toBe(ids.length)
    expect(complete()).toEqual(complete())
  })

  it('belongs to the Feature of a weapon that makes the attack', () => {
    const { effects, modifiers, ...longsword } = items.find(({ label }) => label === 'Longsword')!
    const completed = withDefaultModifiers({
      ...longsword,
      category: EQUIPMENT_CATEGORY_CODE.WEAPON,
      features: [
        { id: 'strike', label: 'Strike', description: '', availableAtLevel: 1, order: 0, effects }
      ]
    })
    expect(completed.modifiers).toBeUndefined()
    expect(abilityGrants(completed.features?.[0]?.modifiers)).toEqual(abilityGrants(modifiers))
  })
})
