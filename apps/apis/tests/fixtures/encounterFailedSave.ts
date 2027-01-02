import { creatureAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/creature'
import { failedSaveSuccessGrant } from '@artificer-toolkit/rules-runtime/testing/failedSaveSuccess'
import { seededSrdCreature } from './srdCreatures'

/** The SRD Wolf as seeded: its Bite asks for a Strength save or knocks its target prone. */
export function createFailedSaveWolf(id: string, label: string) {
  return creatureAuthoredDtoSchema.parse({ ...seededSrdCreature('Wolf'), id, label })
}

/** A homebrew Feature with one use a day that turns a failed save into a success. */
export function createFailedSaveFeatures() {
  return [
    {
      id: crypto.randomUUID(),
      label: 'Iron Will',
      description: 'When you fail a saving throw, you can succeed instead.',
      availableAtLevel: 1,
      order: 90,
      attributes: ['LIMITED_USE' as const],
      charges: {
        id: crypto.randomUUID(),
        limitKind: 'FIXED_AMOUNT' as const,
        scalingKind: 'NONE' as const,
        resetKind: 'LONG_REST' as const,
        amount: 1
      },
      grants: { modifiers: [failedSaveSuccessGrant(crypto.randomUUID())] }
    }
  ]
}
