import { resolveNativeActionFailedSaveChoice } from '@artificer-toolkit/rules-runtime/encounterActionFailedSaveChoice'
import { restoreEncounterActionPending } from '@artificer-toolkit/rules-runtime/encounterActionPendingSnapshot'
import type { NativePauseHandler } from './nativePauseTypes.js'

export const failedSaveChoicePause: NativePauseHandler<'FAILED_SAVE_CHOICE'> = {
  read: ({ pause, snapshot, decision }) => {
    if (!decision) throw new Error('The action requires a failed-save decision.')
    const { twoPhase } = restoreEncounterActionPending(snapshot)
    return {
      kind: 'FAILED_SAVE_CHOICE',
      answer: {
        offer: pause.payload,
        selection: decision,
        outcome: twoPhase?.phase === 'OUTCOME' ? twoPhase : null
      }
    }
  },
  settle: async (answer, { actionSource, currentFailedSave }) => {
    return resolveNativeActionFailedSaveChoice({
      ...actionSource,
      ...answer,
      ...(await currentFailedSave())
    })
  }
}
