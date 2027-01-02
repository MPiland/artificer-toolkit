import { z } from 'zod'
import { isRecord } from '../utils/valueGuards'

declare module '@tanstack/history' {
  interface HistoryState {
    __authoringStepNavigation?: true
  }
}

export const authoringSearchSchema = z.object({
  step: z.preprocess(
    (value) =>
      typeof value === 'string' && value.trim().length > 0
        ? toAuthoringStepSearchValue(value)
        : undefined,
    z.string().optional()
  ),
  /** The System a new authored item or character is created in; absent until chosen. */
  system: z.string().min(1).optional().catch(undefined)
})

export function markAuthoringStepNavigationState<TState extends object>(state: TState) {
  return { ...state, __authoringStepNavigation: true as const }
}

export function isAuthoringStepNavigationState(state: unknown): boolean {
  return isRecord(state) && state.__authoringStepNavigation === true
}

export function readAuthoringStep(search: unknown): string | undefined {
  if (!isRecord(search)) return undefined
  const step = search.step
  return typeof step === 'string' && step.length > 0 ? toAuthoringStepSearchValue(step) : undefined
}

export function getAuthoringStepHref(currentHref: string, stepId: string): string {
  const url = new URL(currentHref, 'http://authoring.local')
  url.searchParams.set('step', toAuthoringStepSearchValue(stepId))
  return `${url.pathname}${url.search}${url.hash}`
}

export function toAuthoringStepSearchValue(stepId: string): string {
  return stepId.trim().toLowerCase()
}

export function areAuthoringStepIdsEqual(
  left: string | undefined,
  right: string | undefined
): boolean {
  return (
    left !== undefined &&
    right !== undefined &&
    toAuthoringStepSearchValue(left) === toAuthoringStepSearchValue(right)
  )
}

/**
 * A move that leaves the author on the record they are editing: to another step of its form, or
 * between history entries of the same page, as the phone's screens are.
 */
export function staysOnAuthoredRecord(
  current: { pathname: string; search: unknown },
  next: { pathname: string; search: unknown }
): boolean {
  return (
    current.pathname === next.pathname &&
    areSearchValuesEqual(withoutStep(current.search), withoutStep(next.search))
  )
}

function withoutStep(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) return {}
  const { step: _step, ...search } = value
  return search
}

function areSearchValuesEqual(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true
  if (Array.isArray(left) && Array.isArray(right)) {
    return (
      left.length === right.length &&
      left.every((entry, index) => areSearchValuesEqual(entry, right[index]))
    )
  }
  if (!isRecord(left) || !isRecord(right)) return false

  const leftKeys = Object.keys(left).sort()
  const rightKeys = Object.keys(right).sort()
  return (
    leftKeys.length === rightKeys.length &&
    leftKeys.every(
      (key, index) => key === rightKeys[index] && areSearchValuesEqual(left[key], right[key])
    )
  )
}
