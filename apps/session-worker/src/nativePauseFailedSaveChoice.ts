import { resolveNativeActionFailedSaveChoice } from '@artificer-toolkit/rules-runtime/encounterActionFailedSaveChoice'
import type { NativePauseHandler } from './nativePauseTypes.js'

export const failedSaveChoicePause: NativePauseHandler<'FAILED_SAVE_CHOICE'> = {
  read: ({ pause, decision }) => {
    if (!decision) throw new Error('The action requires a failed-save decision.')
    return {
      kind: 'FAILED_SAVE_CHOICE',
      answer: { offer: pause.payload, selection: decision }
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
