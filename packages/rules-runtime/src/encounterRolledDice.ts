import type {
  ServerRuleExecutionContinuationDto,
  ServerRuleExecutionResultDto
} from '@artificer-toolkit/schema/shared/rulesExecution'

/** One die a graph was answered with, by the request that asked for it. */
export type RolledDie = { requestId: string; value: number }

/** Every die a run of a graph was answered with so far, in the order it asked. */
export const rolledDice = ({ trace }: Pick<ServerRuleExecutionContinuationDto, 'trace'>) =>
  trace.flatMap(({ evidence }): RolledDie[] =>
    evidence ? [{ requestId: evidence.requestId, value: evidence.value }] : []
  )

/**
 * Answers a graph run again with the dice an earlier run of it rolled, and stops at the first request
 * that run never answered.
 */
export async function replayRolledDice(input: {
  result: ServerRuleExecutionResultDto
  dice: readonly RolledDie[]
  resume: (step: {
    continuation: ServerRuleExecutionContinuationDto
    response: RolledDie
  }) => Promise<ServerRuleExecutionResultDto>
}): Promise<ServerRuleExecutionResultDto> {
  const values = new Map(input.dice.map(({ requestId, value }) => [requestId, value]))
  let { result } = input
  while (result.status === 'PAUSED') {
    const { continuation } = result
    const { requestId } = continuation.request
    const value = values.get(requestId)
    if (value === undefined) break
    result = await input.resume({ continuation, response: { requestId, value } })
  }
  return result
}
