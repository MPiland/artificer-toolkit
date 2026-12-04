import { rejectDomain } from '@artificer-toolkit/encounter-persistence/domainRejections'
import { CharacterSheetCommandError } from '@artificer-toolkit/rules-runtime/character/sheetCommandError'

/**
 * Reports a refused Sheet command as an invalid-state domain rejection that keeps the message the
 * rules runtime wrote for the user. Lives beside the Sheet modules because the shared transport
 * must not import the rules runtime.
 */
export async function reportSheetCommandRefusals<Result>(
  run: () => Promise<Result>
): Promise<Result> {
  try {
    return await run()
  } catch (error) {
    if (error instanceof CharacterSheetCommandError)
      return rejectDomain('INVALID_STATE', error.message)
    throw error
  }
}
