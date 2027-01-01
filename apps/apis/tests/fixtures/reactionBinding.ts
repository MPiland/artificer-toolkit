// Pure fixture data: the real-backend drivers import it, so it must not reach convex-test.
export const reactionBinding = {
  kind: 'MOVEMENT' as const,
  stage: 'BEFORE_LEAVE_REACH' as const,
  perceptionRequirement: null,
  movementInterruption: null
}
