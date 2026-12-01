import { hashKey, useMutationState, type MutationCache } from '@tanstack/react-query'
import type { CharacterSheetCommandInputDto } from '@artificer-toolkit/schema/api/characterSheetCommandInputs'
import { characterSheetCommandMutationKey } from './mutations'
import { ACTION_USE_COMMAND_TYPES } from './optimisticSheet'

const ACTION_USE_COMMANDS: ReadonlySet<string> = new Set(ACTION_USE_COMMAND_TYPES)

/** Whether every field a control names (its command type and targets) matches the command. */
function matchesDraft(command: CharacterSheetCommandInputDto, draft: object) {
  return Object.entries(draft).every(
    ([key, value]) =>
      key === 'commandId' ||
      key === 'expectedVersion' ||
      hashKey([value]) === hashKey([Reflect.get(command, key)])
  )
}

/** Every variable of a Sheet command mutation is the command that was sent. */
function isSheetCommand(variables: unknown): variables is CharacterSheetCommandInputDto {
  return (
    typeof variables === 'object' &&
    variables !== null &&
    'type' in variables &&
    typeof variables.type === 'string'
  )
}

function toPendingCommands(variables: unknown): CharacterSheetCommandInputDto[] {
  return isSheetCommand(variables) ? [variables] : []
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
    .flatMap(({ state }) => toPendingCommands(state.variables))
}

/** The same action-use command is already confirming, so repeating it would spend the use twice. */
export function isActionUseRepeat(
  pending: readonly CharacterSheetCommandInputDto[],
  command: CharacterSheetCommandInputDto
) {
  return (
    ACTION_USE_COMMANDS.has(command.type) && pending.some((other) => matchesDraft(other, command))
  )
}

/** Whether a confirming command holds the whole Sheet: every command that is not an action use. */
export function holdsWholeSheet(pending: readonly CharacterSheetCommandInputDto[]) {
  return pending.some((command) => !ACTION_USE_COMMANDS.has(command.type))
}

export function usePendingSheetCommands(characterId: string, campaignId?: string | null) {
  return useMutationState({
    filters: {
      mutationKey: characterSheetCommandMutationKey(characterId, campaignId),
      status: 'pending'
    },
    select: ({ state }) => toPendingCommands(state.variables)
  }).flat()
}

/**
 * Tells a Sheet control whether a command it could send is still confirming, so only that control
 * waits. The draft names the command's type and targets; it matches an in-flight command that
 * carries the same values for those fields.
 */
export function usePendingSheetCommand(characterId: string, campaignId?: string | null) {
  const pending = usePendingSheetCommands(characterId, campaignId)
  return (draft: PendingCommandDraft) => pending.some((command) => matchesDraft(command, draft))
}

export type PendingCommandDraft = { type: CharacterSheetCommandInputDto['type'] } & Record<
  string,
  unknown
>
