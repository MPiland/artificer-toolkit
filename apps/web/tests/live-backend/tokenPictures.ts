import { expect as playwrightExpect, type Locator, type Page } from '@playwright/test'
import type { EncounterPlayerBrowserFixture } from '../../../apis/tests/developmentEncounterPlayer'

const expect = playwrightExpect.configure({ timeout: 90_000 })

type Color = [number, number, number]
type ScenePoint = { x: number; y: number }

/** A scene position on screen, by the fit the renderer uses: centred at 94% of the largest fit. */
export async function pointOnMap(
  page: Page,
  map: EncounterPlayerBrowserFixture['map'],
  { x, y }: ScenePoint
): Promise<ScenePoint> {
  const bounds = await page.locator('canvas[aria-description]').boundingBox()
  if (!bounds) throw new Error('The scene canvas has no bounds.')
  const scale = Math.min(bounds.width / map.width, bounds.height / map.height) * 0.94
  return {
    x: bounds.x + (bounds.width - map.width * scale) / 2 + x * scale,
    y: bounds.y + (bounds.height - map.height * scale) / 2 + y * scale
  }
}

/** The colour on screen at a point, read from a screenshot so it is what the viewer sees. */
async function colorAt(page: Page, { x, y }: ScenePoint): Promise<Color> {
  const shot = await page.screenshot({ clip: { x: x - 2, y: y - 2, width: 4, height: 4 } })
  return page.evaluate(async (data) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + data
    await image.decode()
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!
    context.drawImage(image, 0, 0)
    const [r, g, b] = context.getImageData(image.width / 2, image.height / 2, 1, 1).data
    return [r!, g!, b!] as [number, number, number]
  }, shot.toString('base64'))
}

/** Waits for the token at a scene position to be painted with its solid-colour picture. */
async function expectPictureOnToken(
  page: Page,
  map: EncounterPlayerBrowserFixture['map'],
  token: ScenePoint,
  color: Color
): Promise<void> {
  // Off centre: a marked token has crosshair lines through its middle.
  const inside = { x: token.x + 5, y: token.y + 5 }
  await expect
    .poll(async () => {
      const painted = await colorAt(page, await pointOnMap(page, map, inside))
      // The picture is re-encoded on upload, so allow for compression.
      return painted.every((channel, index) => Math.abs(channel - color[index]!) <= 40)
        ? 'picture'
        : painted.join(',')
    })
    .toBe('picture')
}

async function hoverToken(
  page: Page,
  map: EncounterPlayerBrowserFixture['map'],
  token: ScenePoint & { label: string }
): Promise<Locator> {
  const at = await pointOnMap(page, map, token)
  await page.mouse.move(at.x, at.y)
  const card = page.getByRole('region', { name: token.label + ' statuses', exact: true })
  await expect(card).toBeVisible()
  return card
}

async function leaveToken(
  page: Page,
  map: EncounterPlayerBrowserFixture['map'],
  card: Locator
): Promise<void> {
  const empty = await pointOnMap(page, map, { x: 150, y: 500 })
  await page.mouse.move(empty.x, empty.y)
  await expect(card).toBeHidden()
}

/** The GM's card for a creature: its picture and everything the player's card withholds. */
export async function verifyGmTokenCard(
  page: Page,
  input: Pick<EncounterPlayerBrowserFixture, 'map' | 'wolf'>,
  evidenceDirectory: string
): Promise<void> {
  const card = await hoverToken(page, input.map, input.wolf)
  await expect(card.locator('img')).toHaveAttribute('src', /^http/)
  await expect(card).toContainText(input.wolf.label)
  await expect(card).toContainText('Hit points')
  await expect(card).toContainText('200 of 200')
  await expect(card).toContainText(/Armor \d+/)
  await expect(card).toContainText(/Speed \d+/)
  await expect(card.getByRole('list', { name: 'Attacks' })).toContainText('Bite')
  await page.screenshot({ caret: 'initial', path: evidenceDirectory + '/gm-token-card.png' })
  await leaveToken(page, input.map, card)
  console.log('Token card journey: the GM saw the full Wolf card and it closed on leaving.')
}

/**
 * A player's view of the pictures and cards: the Wolf's picture and the hero's portrait are painted
 * on their tokens, and a card carries no armor class, speed or attacks. `ownsHero` is whether this
 * player controls the hero, and so reads its exact hit points.
 */
export async function verifyPlayerTokenPictures(
  page: Page,
  input: Pick<EncounterPlayerBrowserFixture, 'map' | 'hero' | 'wolf'>,
  options: {
    pictureColors: { hero: Color; wolf: Color }
    ownsHero: boolean
    evidencePath: string
  }
): Promise<void> {
  await expectPictureOnToken(page, input.map, input.wolf, options.pictureColors.wolf)
  await expectPictureOnToken(page, input.map, input.hero, options.pictureColors.hero)
  await page.screenshot({ caret: 'initial', path: options.evidencePath })

  const wolf = await hoverToken(page, input.map, input.wolf)
  await expect(wolf).toContainText(input.wolf.label)
  // The room sends a player a creature's picture as bytes, never a link that names the creature.
  await expect(wolf.locator('img')).toHaveAttribute('src', /^data:image\//)
  await expect(wolf).not.toContainText(/Hit points|HP \d|Armor|Speed|Bite/)
  await expect(wolf.getByRole('progressbar')).toHaveCount(0)
  await expect(wolf.getByRole('list', { name: 'Attacks' })).toHaveCount(0)
  await leaveToken(page, input.map, wolf)

  const hero = await hoverToken(page, input.map, input.hero)
  await expect(hero.locator('img')).toHaveAttribute('src', /^http/)
  if (options.ownsHero) await expect(hero).toContainText(/HP 1\/\d+/)
  else await expect(hero).not.toContainText(/HP \d/)
  await expect(hero).not.toContainText(/Armor|Speed/)
  await expect(hero.getByRole('list', { name: 'Attacks' })).toHaveCount(0)
  await leaveToken(page, input.map, hero)
  console.log(
    'Token art journey: ' +
      (options.ownsHero ? 'the player' : 'another player') +
      ' saw both pictures on the tokens and only the allowed card fields.'
  )
}
