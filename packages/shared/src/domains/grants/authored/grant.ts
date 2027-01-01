import type {
  AUTHORING_MODE_KIND,
  AUTHORING_SELECTION_KIND,
  AuthoringSelectionDuplicatePolicy,
  ScalingSource,
  ScalingSourcePayload
} from '#core'
import type { SCALING } from '#core'

export type GrantBaseAuthored = {
  id: string
  order: number
}

export type GrantPayloadAuthored<TPayload> =
  | { authoringModeKind: typeof AUTHORING_MODE_KIND.ALL }
  | ({ authoringModeKind: typeof AUTHORING_MODE_KIND.SELECTED } & TPayload)

export type GrantScalingNone<TPayload> =
  | ({
      selectionKind: typeof AUTHORING_SELECTION_KIND.GRANTED
      scalingKind: typeof SCALING.NONE
    } & TPayload)
  | ({
      selectionKind: typeof AUTHORING_SELECTION_KIND.CHOSEN
      scalingKind: typeof SCALING.NONE
      count: number
      selectionDuplicatePolicy: AuthoringSelectionDuplicatePolicy
    } & TPayload)

export type GrantScalingPerLevel<TPayload> =
  | {
      selectionKind: typeof AUTHORING_SELECTION_KIND.GRANTED
      scalingKind: typeof SCALING.PER_LEVEL
      progression: GrantProgression<TPayload>
    }
  | {
      selectionKind: typeof AUTHORING_SELECTION_KIND.CHOSEN
      scalingKind: typeof SCALING.PER_LEVEL
      progression: GrantProgression<
        TPayload & {
          count: number
          selectionDuplicatePolicy: AuthoringSelectionDuplicatePolicy
        }
      >
    }

export type GrantProgressionLevel<TPayload = object> = {
  id: string
  level: number
  order: number
} & TPayload

export type GrantProgression<TPayload = object> = {
  [S in ScalingSource]: {
    levels: GrantProgressionLevel<TPayload>[]
  } & ScalingSourcePayload[S]
}[ScalingSource]

export type GrantScaling<TPayload> = GrantScalingNone<TPayload> | GrantScalingPerLevel<TPayload>

export type ChosenGrant<TPayload> = {
  selectionKind: typeof AUTHORING_SELECTION_KIND.CHOSEN
} & GrantScaling<
  {
    count: number
    selectionDuplicatePolicy: AuthoringSelectionDuplicatePolicy
  } & TPayload
>

export type GrantedGrant<TPayload> = {
  selectionKind: typeof AUTHORING_SELECTION_KIND.GRANTED
} & GrantScaling<TPayload>

export type ScalingGrant<TPayload> = (
  | ChosenGrant<GrantPayloadAuthored<TPayload>>
  | GrantedGrant<GrantPayloadAuthored<TPayload>>
) &
  GrantBaseAuthored

export type StaticGrant<TPayload> = GrantScalingNone<GrantPayloadAuthored<TPayload>> &
  GrantBaseAuthored
