import type {
  FailedByRowAuthored,
  OutcomeAuthored,
  ResultBlockGateAuthored,
  SavingThrowAuthored
} from '#authored'
import {
  EFFECT_KIND,
  type FollowUpSaveAttemptKind,
  type FollowUpSaveBranchKind,
  type FollowUpSaveTiming
} from '#core'
import type { CombatPerceptionRequirement } from '../../vtt/combatPerception.js'

/** What the target perceives of its source, which a repeated save's policy reads each turn. */
export type FollowUpSaveRepeatPerceptionAuthored = {
  kind: 'PERCEPTION'
  observer: 'TARGET'
  subject: 'SOURCE'
  requirement: CombatPerceptionRequirement
}

export type FollowUpSaveRepeatRollInfluenceAuthored = {
  /** A code from the System's roll-influence vocabulary. */
  influence: string
  when: FollowUpSaveRepeatPerceptionAuthored
}

/** The repeat is attempted only on turns its perception requirement is met (or unmet). */
export type FollowUpSaveRepeatAttemptGateAuthored = {
  allow: 'WHEN_MET' | 'WHEN_UNMET'
  when: FollowUpSaveRepeatPerceptionAuthored
}

/**
 * An event that makes the holder repeat this save outside its own turn. The held effect's runtime
 * raises it (a room funnel hook); damage is the only event so far. Closed to the holder's own
 * actions: those are an escape (`lifecycle.escape`), not a repeat trigger.
 */
export type FollowUpSaveRepeatTriggerAuthored = {
  kind: 'DAMAGE_TAKEN'
  /** Whose damage triggers it, the same vocabulary as the `DAMAGE_TAKEN` end trigger. */
  by: 'ANYONE' | 'SOURCE_SIDE'
  /** Any damage type when absent. */
  damageTypeIds?: string[]
  /** How the triggered roll differs from the turn-end one ("advantage if triggered by damage"). */
  rollInfluence?: string
}

/** What a save's branch does when it resolves outcomes. */
export type FollowUpSaveBandAuthored = {
  endCurrent: boolean
  resultKind: 'SINGLE' | 'SEQUENCE'
  /** An immediate save's branch checks it on the target before its outcomes, as a result block's gate does. */
  gate?: ResultBlockGateAuthored
  outcomes: OutcomeAuthored[]
}

export type FollowUpSaveBranchAuthored =
  | { kind: Exclude<FollowUpSaveBranchKind, 'OUTCOMES' | 'FAILED_BY_TIERS'> }
  | ({ kind: 'OUTCOMES' } & FollowUpSaveBandAuthored)

/**
 * What a failed save does. A one-time immediate save may pick one row by how much it failed by, as
 * a direct save's `FAILED_BY_TIERS` path does: only the highest row reached applies.
 */
export type FollowUpSaveFailureAuthored =
  | FollowUpSaveBranchAuthored
  | { kind: 'FAILED_BY_TIERS'; results: (FailedByRowAuthored & FollowUpSaveBandAuthored)[] }

export type FollowUpSaveAuthored = {
  id: string
  effectKind: typeof EFFECT_KIND.FOLLOW_UP_SAVE
  timing: FollowUpSaveTiming
  /** Required only when a one-time immediate save repeats after a failure. */
  repeatTiming?: Exclude<FollowUpSaveTiming, 'ON_TRIGGERS_ONLY'>
  /** System-authored policy for a repeated save; runtime evaluation stays outside this contract. */
  repeatRollInfluence?: FollowUpSaveRepeatRollInfluenceAuthored
  repeatAttemptGate?: FollowUpSaveRepeatAttemptGateAuthored
  /** Events that repeat the save besides its timing; `ON_TRIGGERS_ONLY` repeats it on these alone. */
  repeatTriggers?: FollowUpSaveRepeatTriggerAuthored[]
  savingThrow: SavingThrowAuthored
  attempts:
    | {
        kind: Extract<FollowUpSaveAttemptKind, 'ONCE'>
        repeatOnFailure?: boolean
      }
    | {
        kind: Extract<FollowUpSaveAttemptKind, 'THRESHOLDS'>
        successesToEnd: number
        failuresToResolve: number
        consecutive: boolean
      }
  onSuccess: FollowUpSaveBranchAuthored
  onFailure: FollowUpSaveFailureAuthored
  onDurationComplete?: FollowUpSaveBranchAuthored
}
