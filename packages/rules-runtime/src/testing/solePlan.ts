/**
 * The one plan of a compiled list that holds at most one: null for an empty list, and a throw for a
 * list of several, so a test that reads one plan also proves there is no second.
 */
export function solePlan<TPlan>(plans: readonly TPlan[]): TPlan | null
export function solePlan<TPlan>(plans: readonly TPlan[] | undefined): TPlan | null | undefined
export function solePlan<TPlan>(plans: readonly TPlan[] | undefined): TPlan | null | undefined {
  if (!plans) return undefined
  if (plans.length > 1) throw new Error(`Expected at most one plan, found ${plans.length}.`)
  return plans[0] ?? null
}
