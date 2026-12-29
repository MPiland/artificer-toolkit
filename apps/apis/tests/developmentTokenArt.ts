import assert from 'node:assert/strict'
import sharp from 'sharp'
import type { ConvexHttpClient } from 'convex/browser'
import { api } from '../convex/_generated/api'

/** Solid pictures no token or map colour comes near, so a browser can tell them apart on the canvas. */
export const WOLF_PICTURE_COLOR: [number, number, number] = [255, 0, 255]
export const HERO_PICTURE_COLOR: [number, number, number] = [0, 255, 0]

type UploadClient = Pick<ConvexHttpClient, 'action' | 'mutation'>

async function uploadSolidPicture<AssetId extends string>(
  color: [number, number, number],
  createUpload: (file: {
    originalFileName: string
    declaredMimeType: 'image/png'
    declaredBytes: number
    idempotencyKey: string
  }) => Promise<{ assetId: AssetId; url: string }>
) {
  const [r, g, b] = color
  const bytes = await sharp({
    create: { width: 640, height: 640, channels: 3, background: { r, g, b } }
  })
    .png()
    .toBuffer()
  const intent = await createUpload({
    originalFileName: 'token.png',
    declaredMimeType: 'image/png',
    declaredBytes: bytes.byteLength,
    idempotencyKey: crypto.randomUUID()
  })
  const uploaded = await fetch(intent.url, {
    method: 'PUT',
    body: new Uint8Array(bytes),
    headers: { 'content-type': 'image/png' }
  })
  assert.equal(uploaded.status, 200)
  return { assetId: intent.assetId, crop: { x: 0, y: 0, width: 1, height: 1 } }
}

/** Gives a Creature draft its art; publishing the draft makes it the active art. */
export async function uploadCreatureDraftArt(client: UploadClient, subjectId: string) {
  const target = { type: 'AUTHORED_IMAGE' as const, subjectKind: 'CREATURE' as const, subjectId }
  const saved = await uploadSolidPicture(WOLF_PICTURE_COLOR, (file) =>
    client.mutation(api.media.authoredAssets.createUpload, { target, ...file })
  )
  await client.action(api.media.authoredActions.save, { target, ...saved })
}

export async function uploadCharacterPortrait(client: UploadClient, characterId: string) {
  const target = { type: 'CHARACTER_PORTRAIT' as const, characterId }
  const saved = await uploadSolidPicture(HERO_PICTURE_COLOR, (file) =>
    client.mutation(api.media.characterPortraitAssets.createUpload, { target, ...file })
  )
  await client.action(api.media.characterPortraitActions.save, { target, ...saved })
}
