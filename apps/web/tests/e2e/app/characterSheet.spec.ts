import { expect, test } from './support/auth.fixture'
import { verifyPersonalSheet, verifyPersonalSheetExtras } from './support/characterSheet'
import { keepWebGLPixels, rollDefaultD20 } from './support/dice'

test('runs the native personal Character Sheet proof', async ({ authenticatedPage: page }) => {
  test.setTimeout(900_000)
  page.setDefaultTimeout(30_000)
  const characterId = process.env.CONVEX_E2E_CHARACTER_ID
  if (!characterId)
    throw new Error('CONVEX_E2E_CHARACTER_ID is required for the Sheet browser proof.')
  await page.goto(`/characters/${characterId}`, { waitUntil: 'networkidle' })
  await verifyPersonalSheet(page)
  await verifyPersonalSheetExtras(page)
})

test('rolls a Forged d20 that rests on the rolled value, or shows it still with reduced motion', async ({
  authenticatedPage: page
}) => {
  test.setTimeout(180_000)
  page.setDefaultTimeout(30_000)
  const characterId = process.env.CONVEX_E2E_CHARACTER_ID
  if (!characterId)
    throw new Error('CONVEX_E2E_CHARACTER_ID is required for the Sheet browser proof.')
  const sheet = `/characters/${characterId}`

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(sheet, { waitUntil: 'networkidle' })
  const still = await rollDefaultD20(page)
  expect(still.canvasPixels).toBeNull()

  // A fresh load: a die canvas, once mounted, stays for the life of the page.
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await keepWebGLPixels(page)
  const model = page.waitForResponse((response) => response.url().endsWith('/models/d20.glb'))
  await page.goto(sheet, { waitUntil: 'networkidle' })
  const thrown = await rollDefaultD20(page)
  expect((await model).ok()).toBe(true)
  // The result appears over the canvas only once the die has come to rest, with the die still drawn.
  expect(thrown.canvasPixels).toBeGreaterThan(0)
})
