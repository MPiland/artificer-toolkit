import { constantTimeEqual } from 'better-auth/crypto'
import { domainRejectionErrorDataSchema } from '@artificer-toolkit/schema/api/domainRejections'
import {
  liveRoomInputsInputSchema,
  type LiveRoomInputsInput,
  type LiveRoomInputsResponse
} from '@artificer-toolkit/schema/api/liveRoomInputs'
import { readRoomInputsBatch } from '@artificer-toolkit/schema/api/liveRoomInputsBatch'
import { makeFunctionReference } from 'convex/server'
import { ConvexError } from 'convex/values'
import { z } from '@artificer-toolkit/schema/zod'
import { httpAction, type ActionCtx } from '../_generated/server'

const bootstrap = makeFunctionReference<'query', JsonObject, unknown>(
  'liveSessions/bootstrap:bootstrap'
)
const activate = makeFunctionReference<'mutation', JsonObject, unknown>(
  'liveSessions/state:activate'
)
const recoverStorage = makeFunctionReference<'mutation', JsonObject, unknown>(
  'liveSessions/authority:recoverStorage'
)
const checkpoint = makeFunctionReference<'mutation', JsonObject, unknown>(
  'liveSessions/checkpoint:publish'
)
const chatCheckpoint = makeFunctionReference<'mutation', JsonObject, unknown>(
  'liveSessions/checkpoint:publishChat'
)
const present = makeFunctionReference<'mutation', JsonObject, unknown>(
  'scenes/presentations:setFromRoom'
)
const beginDrain = makeFunctionReference<'mutation', JsonObject, unknown>(
  'liveSessions/authority:beginDrain'
)
const release = makeFunctionReference<'mutation', JsonObject, unknown>(
  'liveSessions/authority:release'
)
const roomAuthorization = makeFunctionReference<'query', JsonObject, unknown>(
  'liveSessions/roomAuthorization:read'
)
const roomSceneCapture = makeFunctionReference<'query', JsonObject, unknown>(
  'liveSessions/transientCapture:roomScene'
)
const roomInputs = makeFunctionReference<'query', LiveRoomInputsInput, LiveRoomInputsResponse>(
  'liveSessions/roomInputs:read'
)
const creatureArt = makeFunctionReference<'action', JsonObject, unknown>(
  'media/authoredActions:creatureThumbnail'
)
const jsonObjectSchema = z.record(z.string(), z.json())
type JsonObject = z.infer<typeof jsonObjectSchema>
const noStore = { 'Cache-Control': 'no-store' }

export const bootstrapHttp = liveStateHttp(
  true,
  'Live Session bootstrap unavailable.',
  (ctx, input) => ctx.runQuery(bootstrap, input)
)
export const roomAuthorizationHttp = liveStateHttp(
  false,
  'Live Session authorization unavailable.',
  (ctx, input) => ctx.runQuery(roomAuthorization, input)
)
export const roomSceneCaptureHttp = liveStateHttp(
  false,
  'Live Session Scene capture unavailable.',
  (ctx, input) => ctx.runQuery(roomSceneCapture, input)
)
export const roomInputsHttp = liveStateHttp(
  false,
  'Live Session room inputs unavailable.',
  (ctx, input) =>
    readRoomInputsBatch(
      (page) => ctx.runQuery(roomInputs, page),
      liveRoomInputsInputSchema.parse(input)
    )
)
export const creatureArtHttp = liveStateHttp(
  false,
  'Live Session creature picture unavailable.',
  (ctx, input) => ctx.runAction(creatureArt, input)
)
export const activateHttp = liveStateHttp(
  false,
  'Live Session activation unavailable.',
  (ctx, input) => ctx.runMutation(activate, input)
)
export const recoverStorageHttp = liveStateHttp(
  false,
  'Live Session storage recovery unavailable.',
  (ctx, input) => ctx.runMutation(recoverStorage, input)
)
export const checkpointHttp = liveStateHttp(
  false,
  'Live Session checkpoint unavailable.',
  (ctx, input) => ctx.runMutation(checkpoint, input)
)
export const chatCheckpointHttp = liveStateHttp(
  false,
  'Live Session chat checkpoint unavailable.',
  (ctx, input) => ctx.runMutation(chatCheckpoint, input)
)
export const presentHttp = liveStateHttp(
  false,
  'Live Session presentation unavailable.',
  (ctx, input) => ctx.runMutation(present, input)
)
export const beginDrainHttp = liveStateHttp(
  false,
  'Live Session drain unavailable.',
  (ctx, input) => ctx.runMutation(beginDrain, input)
)
export const releaseHttp = liveStateHttp(false, 'Live Session release unavailable.', (ctx, input) =>
  ctx.runMutation(release, input)
)

/**
 * Convex's own messages for a function stopped at its execution limit and for one refused before it
 * ran because the isolate was short of memory (`IsolateNotClean`; a nested call's error carries only
 * the message). The function changed nothing, so the room offers a retry (503) instead of reporting
 * stale state (409).
 */
const CONVEX_STOPPED_MESSAGES = ['Function execution timed out', 'Selected isolate was not clean']

/** Whether Convex stopped or refused a nested call, rather than the call failing itself. */
export function isStoppedByConvex(error: unknown): boolean {
  return (
    error instanceof Error &&
    !(error instanceof ConvexError) &&
    CONVEX_STOPPED_MESSAGES.some((message) => error.message.includes(message))
  )
}

/** Worker-secret routes; `requireUserIdentity` additionally requires the forwarded user token. */
function liveStateHttp(
  requireUserIdentity: boolean,
  unavailableMessage: string,
  run: (ctx: ActionCtx, input: JsonObject) => Promise<unknown>
) {
  return httpAction(async (ctx, request) => {
    const denied = await authorize(ctx, request, requireUserIdentity)
    if (denied) return denied
    const input = await parseBody(request)
    if (input instanceof Response) return input
    try {
      return jsonResponse(await run(ctx, input))
    } catch (error) {
      // Only expected domain rejections reach the room; every other failure stays redacted.
      const rejection =
        error instanceof ConvexError ? domainRejectionErrorDataSchema.safeParse(error.data) : null
      if (rejection?.success) return jsonResponse(rejection.data, 422)
      return textResponse(unavailableMessage, isStoppedByConvex(error) ? 503 : 409)
    }
  })
}

async function authorize(
  ctx: { auth: { getUserIdentity: () => Promise<unknown> } },
  request: Request,
  requireUserIdentity: boolean
): Promise<Response | null> {
  const secret = process.env.LIVE_SESSION_WORKER_SECRET
  if (!secret || new TextEncoder().encode(secret).byteLength < 32)
    return textResponse('Live Session state unavailable.', 503)
  const supplied = request.headers.get('x-artificer-live-session-secret')
  if (!supplied || !constantTimeEqual(supplied, secret)) return textResponse('Unauthorized.', 401)
  if (requireUserIdentity && !(await ctx.auth.getUserIdentity()))
    return textResponse('Unauthorized.', 401)
  return null
}

async function parseBody(request: Request): Promise<JsonObject | Response> {
  try {
    // Exact args and returns are validated by the referenced internal Convex function.
    return jsonObjectSchema.parse(await request.json())
  } catch {
    return textResponse('Invalid JSON.', 400)
  }
}

function jsonResponse(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    headers: { ...noStore, 'Content-Type': 'application/json' },
    status
  })
}

function textResponse(body: string, status: number): Response {
  return new Response(body, {
    headers: { ...noStore, 'Content-Type': 'text/plain; charset=utf-8' },
    status
  })
}
