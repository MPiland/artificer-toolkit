import type { MutationCtx } from '../../convex/_generated/server'

/** A stored import job in its staging phase, for tests of what an open or finished job changes. */
export function insertImportJob(
  ctx: MutationCtx,
  { id, ownerUserId, status }: { id: string; ownerUserId: string; status: 'RUNNING' | 'COMPLETED' }
) {
  const previewId = crypto.randomUUID()
  const now = new Date().toISOString()
  return ctx.db.insert('importJobs', {
    id,
    ownerUserId,
    previewId,
    command: {
      commandId: crypto.randomUUID(),
      previewId,
      selectedEntryIds: [],
      resolutions: [],
      customContentChoices: []
    },
    inputFingerprint: '0'.repeat(64),
    source: 'ARTIFICER_JSON',
    status,
    terminalStatus: null,
    phase: 'STAGING',
    entryIndex: 0,
    cursor: null,
    processedEntries: 0,
    totalEntries: 1,
    expectedStageCount: 1,
    stagedStageCount: 1,
    failureReason: null,
    summary: null,
    cleanupTableIndex: 0,
    cleanupCursor: null,
    expiresAt: Date.now() + 60_000,
    createdAt: now,
    updatedAt: now
  })
}
