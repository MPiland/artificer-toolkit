import { hashKey, useMutationState, type MutationCache } from '@tanstack/react-query'
import { characterSheetCommandMutationKey } from './mutations'

type PendingCommand = { type: string; [field: string]: unknown }

/**
 * Commands that spend a use (a cast, a slot, a charge). Each has an optimistic projection, so the
 * Sheet shows the result at once and only the control that sent one waits for the server; the rest
 * of the Sheet stays usable and later commands queue behind it. Every other command still holds the
 * whole Sheet until the server answers.
 */
const ACTION_USE_COMMANDS: ReadonlySet<string> = new Set([
  'CAST_SPELL',
  'USE_SPELL_SLOT',
  'RESTORE_SPELL_SLOT',
  'USE_RESOURCE',
  'RESTORE_RESOURCE',
  'USE_SHEET_RESOURCE',
  'RECOVER_SHEET_RESOURCE'
])

/** Whether every field a control names (its command type and targets) matches the command. */
function matchesDraft(command: PendingCommand, draft: object) {
  return Object.entries(draft).every(
    ([key, value]) =>
      key === 'commandId' ||
      key === 'expectedVersion' ||
      hashKey([value]) === hashKey([Reflect.get(command, key)])
  )
}

function toPendingCommand(variables: unknown): PendingCommand[] {
  return typeof variables === 'object' &&
    variables !== null &&
    'type' in variables &&
    typeof variables.type === 'string'
    ? [{ ...variables, type: variables.type }]
    : []
}

/** The Sheet commands still confirming, read at call time so a double click cannot slip past. */
export function readPendingSheetCommands(
  cache: MutationCache,
  characterId: string,
  campaignId?: string | null
) {
  return cache
    .findAll({
      mutationKey: characterSheetCommandMutationKey(characterId, campaignId),
      status: 'pending'
    })
    .flatMap(({ state }) => toPendingCommand(state.variables))
}

/** The same action-use command is already confirming, so repeating it would spend the use twice. */
export function isActionUseRepeat(pending: readonly PendingCommand[], command: PendingCommand) {
  return (
    ACTION_USE_COMMANDS.has(command.type) && pending.some((other) => matchesDraft(other, command))
  )
}

/** Whether a confirming command holds the whole Sheet: every command that is not an action use. */
export function holdsWholeSheet(pending: readonly PendingCommand[]) {
  return pending.some((command) => !ACTION_USE_COMMANDS.has(command.type))
}

export function usePendingSheetCommands(characterId: string, campaignId?: string | null) {
  return useMutationState({
    filters: {
      mutationKey: characterSheetCommandMutationKey(characterId, campaignId),
      status: 'pending'
    },
    select: ({ state }) => toPendingCommand(state.variables)
  }).flat()
}

/**
 * Tells a Sheet control whether a command it could send is still confirming, so only that control
 * waits. The draft names the command's type and targets; it matches an in-flight command that
 * carries the same values for those fields.
 */
export function usePendingSheetCommand(characterId: string, campaignId?: string | null) {
  const pending = usePendingSheetCommands(characterId, campaignId)
  return (draft: object) => pending.some((command) => matchesDraft(command, draft))
}
