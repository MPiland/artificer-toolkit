import type {
  CastingTimeUnitCode,
  SpellComponent,
  SpellAttribute,
  SUBJECT,
  AuthoredRecordStatus
} from '#core'
import type { EffectAuthored } from '#authored'

/**
 * How long a spell takes to cast, stated once as its line prints it (D243). Only minutes and hours
 * carry an amount. `reactionText` is the printed condition of a reaction ("which you take when you
 * are hit by an attack"): display text only, since an Effect's `reactionTrigger` is what runs.
 */
export type CastingTimeAuthored =
  | { unit: Extract<CastingTimeUnitCode, 'ACTION' | 'BONUS_ACTION'> }
  | { unit: Extract<CastingTimeUnitCode, 'REACTION'>; reactionText?: string }
  | { unit: Extract<CastingTimeUnitCode, 'MINUTE' | 'HOUR'>; amount: number }

export type SpellAuthored = {
  kind: typeof SUBJECT.SPELL
  id: string
  label: string
  status?: AuthoredRecordStatus
  attributes?: SpellAttribute[]
  components?: SpellComponent[]
  description: string
  castingTime: CastingTimeAuthored
  effects?: EffectAuthored[]
  level: number // int
  classIds: string[]
  magicSchoolId: string
  materialDescription?: string
  userId: string
  systemId: string
}
