import {
  liveSessionWebSocketServerMessageDtoSchema,
  type LiveSessionWebSocketServerMessageDto
} from '@artificer-toolkit/schema/api/liveSessions'
import type { LiveSessionRoomSceneCapture } from '@artificer-toolkit/schema/api/liveSessionTransient'
import type { LiveSessionScenePublicationDto } from '@artificer-toolkit/schema/api/liveSessionState'
import { type SceneBaseOrdinals } from '@artificer-toolkit/schema/api/sceneGeometry'
import { type SceneLiveStateHeader } from '@artificer-toolkit/schema/api/sceneLiveState'
import { type CampaignSceneStateDto } from '@artificer-toolkit/schema/api/vttScenes'
import { type SceneViewer } from '@artificer-toolkit/shared/vtt'
import { z } from 'zod'
import { meterFrame } from './roomMeter.js'
import { type AccountBucketKind } from './roomRateLimits.js'
import type { RoomSceneLight } from './roomSceneVision.js'

/**
 * What survives hibernation about a socket. `admissionDeadline` (the admission's token expiry) and
 * `feeds` are set only while the socket is admitted and cleared when it is challenged or closed, so
 * a woken room restores an admission only for a socket that held one. No token is ever stored.
 */
export const socketAttachmentSchema = z.strictObject({
  acceptedAt: z.number().int().positive(),
  admissionDeadline: z.nullable(z.number().int().positive()),
  authSubject: z.string().min(1),
  authorityEpoch: z.string().uuid(),
  campaignId: z.string().uuid(),
  feeds: z.nullable(
    z.strictObject({
      characterSheet: z.nullable(z.string().uuid()),
      encounterSession: z.nullable(
        z.strictObject({
          timeline: z.boolean(),
          shown: z.nullable(
            z.strictObject({
              encounterId: z.string().uuid(),
              occurrenceId: z.string().uuid(),
              occurrenceVersion: z.number().int().nonnegative()
            })
          )
        })
      ),
      campaignSummary: z.boolean()
    })
  ),
  membershipEpoch: z.nullable(z.iso.datetime({ offset: true })),
  role: z.enum(['OWNER', 'PLAYER']),
  socketId: z.string().uuid(),
  ticketExpiresAt: z.number().int().positive(),
  userId: z.string().uuid()
})
export type SocketAttachment = z.infer<typeof socketAttachmentSchema>

export interface Admission {
  deadline: number
  generation: number
  membershipEpoch: string
  role: 'OWNER' | 'PLAYER'
  userId: string
}

/**
 * Who issues a committed command: a member on their socket, or the room itself, which declines a
 * reaction offer whose time ran out as the Campaign owner (D207); no socket awaits that one.
 */
export type RoomCommandIssuer =
  | { socket: WebSocket; admission: Admission; value: SocketAttachment }
  | {
      socket: null
      admission: Pick<Admission, 'role' | 'userId'>
      value: Pick<SocketAttachment, 'authorityEpoch' | 'campaignId'>
    }

/**
 * The room's shared Scene: every entity (never filtered for one member), each token's and
 * barrier's definition ordinal and the bound Encounter.
 */
export interface TransientCache {
  baseOrdinals: SceneBaseOrdinals
  characterRevisions: LiveSessionRoomSceneCapture['observedCharacterRevisions']
  /** Characters the vision left out as unassigned; assigning one makes it stale. */
  unassignedCharacterIds: string[]
  encounterId: string | null
  key: string
  scene: CampaignSceneStateDto | null
  /** What the presented Scene is lit with beside itself; null when no Scene is presented. */
  light: RoomSceneLight | null
  /** The Scene as stored; derived Character vision is never persisted as an override. */
  uncomposedScene: CampaignSceneStateDto | null
  sceneHeader: SceneLiveStateHeader | null
  presentation: LiveSessionScenePublicationDto['presentation'] | null
}

export function attachment(socket: WebSocket): SocketAttachment | null {
  const parsed = socketAttachmentSchema.safeParse(socket.deserializeAttachment())
  return parsed.success ? parsed.data : null
}

export function viewer(value: Pick<Admission, 'role' | 'userId'>): SceneViewer {
  return {
    role: value.role === 'OWNER' ? 'GM' : 'PLAYER',
    userId: value.userId
  }
}

export function send(socket: WebSocket, message: LiveSessionWebSocketServerMessageDto): void {
  if (socket.readyState !== WebSocket.OPEN) return
  socket.send(JSON.stringify(liveSessionWebSocketServerMessageDtoSchema.parse(message)))
  meterFrame(socket, message.type)
}

export function accountBucket(
  kind: AccountBucketKind,
  value: SocketAttachment,
  admission: Admission
) {
  return {
    epoch: value.authorityEpoch,
    kind,
    role: admission.role,
    userId: admission.userId
  } as const
}

/**
 * A stored command receipt sent again for an exact retry. Its Scene or binding result reports
 * `replayed: true`, as Convex's replays do; an Encounter result has no replay flag.
 */
export function replayReceipt(receiptJson: string): LiveSessionWebSocketServerMessageDto {
  return replayMessage(liveSessionWebSocketServerMessageDtoSchema.parse(JSON.parse(receiptJson)))
}

export function replayMessage(
  receipt: LiveSessionWebSocketServerMessageDto
): LiveSessionWebSocketServerMessageDto {
  if (receipt.type !== 'COMMAND_COMMITTED')
    throw new Error('Live Session command receipt is invalid.')
  const { delta } = receipt
  if (delta?.scope === 'SCENE')
    return {
      ...receipt,
      delta: { ...delta, result: { ...delta.result, replayed: true } }
    }
  if (delta?.scope === 'ENCOUNTER_BINDING')
    return {
      ...receipt,
      delta: { ...delta, result: { ...delta.result, replayed: true } }
    }
  return receipt
}
