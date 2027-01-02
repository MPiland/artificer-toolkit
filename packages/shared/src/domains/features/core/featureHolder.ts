import type { FeatureBaseAuthored } from '#authored'
import { SPELLCASTING_ABILITY_REFERENCE } from '../../core/abilityReference.js'
import { pathFacetPlace, type FacetPlace } from '../../shared/core/facetPlace.js'
import {
  CREATURE_BONUS_KINDS,
  OUTCOME_BONUS_REGISTRY,
  type OutcomeBonusKind
} from '../../shared/core/outcomeBonus.js'

type FeatureGrantKey = keyof NonNullable<FeatureBaseAuthored['grants']>

const GRANT_LABELS = {
  feats: 'Feat Grants',
  modifiers: 'Modifier Grants',
  proficiencies: 'Proficiency Grants',
  senses: 'Sense Grants',
  spells: 'Spell Grants',
  spellSlots: 'Spell Slots'
} as const satisfies Record<FeatureGrantKey, string>

/**
 * What is read of a feature held by something other than a Character or an item: its grants, and the
 * restrictions of its effects' paths. Its own Restrictions, and its options' Restrictions and grants,
 * are read for neither. The authoring maps offer, and publication accepts, exactly this.
 *
 * `offersActions` is the one switch for what its features do in play: while it is off, no authoring
 * form shows their effects, options, option choices, charges or attributes (which turn charges on),
 * and what is stored stays (D250).
 *
 * `bonusKinds` are the bonus rows its amounts can add; while nothing it does is played, none is refused.
 *
 * A Creature's own Proficiencies and Senses are its stat block's, never a feature's. A Vehicle's
 * features are read as text.
 */
export const FEATURE_HOLDERS = {
  CREATURE: {
    label: 'Creature',
    grants: ['modifiers', 'spells', 'spellSlots'],
    pathPlaces: ['ATTACK_PATH', 'SAVE_PATH'],
    bonusKinds: CREATURE_BONUS_KINDS,
    offersActions: true
  },
  VEHICLE: { label: 'Vehicle', grants: [], pathPlaces: [], bonusKinds: null, offersActions: false }
} as const satisfies Record<
  string,
  {
    label: string
    grants: readonly FeatureGrantKey[]
    pathPlaces: readonly FacetPlace[]
    bonusKinds: readonly OutcomeBonusKind[] | null
    offersActions: boolean
  }
>

export type FeatureHolder = keyof typeof FEATURE_HOLDERS

type StoredFeatureParts = {
  readonly restrictions?: unknown
  readonly grants?: { readonly [key: string]: unknown }
  readonly effects?: readonly {
    readonly paths?: readonly { readonly pathCode?: string; readonly restrictions?: unknown }[]
  }[]
}

/** The parts of `features` that nothing reads for their holder, each with its path and the reason. */
export function unreadFeatureParts(
  holder: FeatureHolder,
  features: readonly (StoredFeatureParts & { readonly options?: readonly StoredFeatureParts[] })[]
): { path: (string | number)[]; message: string }[] {
  const { label, grants: readGrants, pathPlaces, bonusKinds } = FEATURE_HOLDERS[holder]
  const partsOf = (
    { restrictions, grants = {}, effects = [] }: StoredFeatureParts,
    kind: 'feature' | 'option'
  ) => [
    ...(restrictions === undefined
      ? []
      : [
          {
            path: ['restrictions'],
            message: `Restrictions cannot be used on a ${label}'s feature or option.`
          }
        ]),
    ...Object.entries(GRANT_LABELS).flatMap(([key, grantLabel]) => {
      const held = grants[key]
      const isRead = kind === 'feature' && readGrants.some((read) => read === key)
      return isRead || held === undefined || (Array.isArray(held) && held.length === 0)
        ? []
        : [
            {
              path: ['grants', key],
              message: `${grantLabel} cannot be used on a ${label}'s ${kind}.`
            }
          ]
    }),
    ...effects.flatMap(({ paths = [] }, effectIndex) =>
      paths.flatMap(({ pathCode, restrictions: pathRestrictions }, pathIndex) => {
        const place = pathCode === undefined ? undefined : pathFacetPlace(pathCode)
        return pathRestrictions === undefined || !place || pathPlaces.some((read) => read === place)
          ? []
          : [
              {
                path: ['effects', effectIndex, 'paths', pathIndex, 'restrictions'],
                message: `${place === 'USE_PATH' ? 'On Use restrictions' : 'Restrictions'} cannot be used on a ${label}'s action.`
              }
            ]
      })
    )
  ]
  const unreadBonuses = bonusKinds
    ? bonusRows(features).flatMap(({ path, kind, ability }) => {
        if (!bonusKinds.some((read) => read === kind))
          return [
            {
              path: [...path, 'bonusKind'],
              message: `A ${label} has no skill total or class level to add. Choose ${bonusKinds.map((kind) => OUTCOME_BONUS_REGISTRY[kind].label).join(' or ')}.`
            }
          ]
        return ability === SPELLCASTING_ABILITY_REFERENCE
          ? [
              {
                path: [...path, 'ability'],
                message: `A ${label} has no spellcasting ability to add. Choose an ability.`
              }
            ]
          : []
      })
    : []
  return features
    .flatMap((feature, featureIndex) => [
      ...partsOf(feature, 'feature').map(({ path, message }) => ({
        path: [featureIndex, ...path],
        message
      })),
      ...(feature.options ?? []).flatMap((option, optionIndex) =>
        partsOf(option, 'option').map(({ path, message }) => ({
          path: [featureIndex, 'options', optionIndex, ...path],
          message
        }))
      )
    ])
    .concat(unreadBonuses)
}

/** The bonus rows `value` holds, at any depth, each where it stands. */
function bonusRows(
  value: unknown,
  path: (string | number)[] = []
): { path: (string | number)[]; kind: string; ability: unknown }[] {
  if (typeof value !== 'object' || value === null) return []
  if ('bonusKind' in value && typeof value.bonusKind === 'string')
    return [
      { path, kind: value.bonusKind, ability: 'ability' in value ? value.ability : undefined }
    ]
  return Array.isArray(value)
    ? value.flatMap((entry, index) => bonusRows(entry, [...path, index]))
    : Object.entries(value).flatMap(([key, entry]) => bonusRows(entry, [...path, key]))
}
