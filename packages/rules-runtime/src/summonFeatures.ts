import type { SummonStatBlockDto } from '@artificer-toolkit/schema/effects/manifest'
import type { CreatureAuthored } from '@artificer-toolkit/shared/subjects/authored'

/**
 * A part of what a summon authors (an attack's effect, roll, range, path or outcome, or the feature
 * of its grants) takes its owner's id with its first eight digits replaced by the part's number, so
 * every part has a stable id of its own across casts.
 */
export function summonPartId(ownerId: string, part: number) {
  return `${part.toString(16).padStart(8, '0')}${ownerId.slice(8)}`
}

/**
 * The Creature Features a stat block's own modifiers become: one, or none for a stat block without
 * any. Its id is a part of the conjured creature's (`summonPartId`).
 */
export function summonGrantFeatures(
  holderId: string,
  { attacks = [], grants }: Pick<SummonStatBlockDto, 'attacks' | 'grants'>
): CreatureAuthored['features'] {
  return grants?.modifiers?.length
    ? [
        {
          id: summonPartId(holderId, 6),
          label: 'Defenses',
          description: '',
          grants: { modifiers: grants.modifiers },
          order: Math.max(0, ...attacks.map(({ order }) => order)) + 1
        }
      ]
    : []
}
