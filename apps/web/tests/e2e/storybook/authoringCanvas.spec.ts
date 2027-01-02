import { expect, test, type Page } from '@playwright/test'

const story = (name: string) =>
  `/iframe.html?id=forms-authoring-canvas-in-the-layout--${name}&viewMode=story`

test.use({ viewport: { width: 1440, height: 900 } })
test.setTimeout(120_000)

async function openStory(page: Page, name: string, rootBox: string) {
  await page.goto(story(name))
  const root = page.getByRole('group', { name: rootBox, exact: true })
  await expect(root).toBeVisible({ timeout: 60_000 })
  return root
}

/** The features of the record, as the handles that reorder them name them. */
const featureOrder = (page: Page) =>
  page
    .getByRole('button', { name: /^Reorder / })
    .evaluateAll((handles) => handles.map((handle) => handle.getAttribute('aria-label')))

test.describe('the authoring canvas in the authoring page', () => {
  test('reorders by the keyboard, undoes it, adds a part, and keeps all of it over a save and a reload', async ({
    page
  }) => {
    await openStory(page, 'owned-feat-draft', 'Grappler')
    const [first, second] = await featureOrder(page)
    expect([first, second]).toEqual(['Reorder Advantage on Grappled Target', 'Reorder Pin'])

    await page.getByRole('button', { name: 'Reorder Pin', exact: true }).focus()
    await page.keyboard.press('Enter')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('Enter')
    await expect.poll(() => featureOrder(page)).toEqual([second, first])

    await page.keyboard.press('Control+z')
    await expect.poll(() => featureOrder(page)).toEqual([first, second])
    await page.getByRole('button', { name: 'Redo', exact: true }).click()
    await expect.poll(() => featureOrder(page)).toEqual([second, first])

    await page.getByRole('button', { name: 'Add feature', exact: true }).click()
    const added = page.getByRole('group', { name: 'Feature 3, under Features', exact: true })
    await added.getByRole('button', { name: 'Basic Info', exact: true }).click()
    await added.getByRole('textbox', { name: /^Name/ }).fill('Hold Fast')
    await expect.poll(() => featureOrder(page)).toEqual([second, first, 'Reorder Hold Fast'])

    await page.getByRole('button', { name: 'Save Draft', exact: true }).click()
    await expect
      .poll(() => page.evaluate(() => sessionStorage.getItem('authoring-canvas-story-draft')))
      .toContain('Hold Fast')

    await page.reload()
    await expect(page.getByRole('group', { name: 'Grappler', exact: true })).toBeVisible({
      timeout: 60_000
    })
    await expect.poll(() => featureOrder(page)).toEqual([second, first, 'Reorder Hold Fast'])
  })

  for (const [surface, width] of [
    ['canvas', 1440],
    ['phone', 390]
  ] as const) {
    test(`says a keyboard move on the ${surface} by the row's name and place, never by its id`, async ({
      page
    }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.goto(story('owned-feat-draft'))
      const handle = page.getByRole('button', { name: 'Reorder Pin', exact: true })
      await expect(page.getByText('Grappler').first()).toBeVisible({ timeout: 60_000 })
      // A phone shows one box to a screen; the list is the screen its row goes to.
      if (surface === 'phone') {
        await page.getByRole('button', { name: 'Open Features', exact: true }).click()
      }
      await expect(handle).toBeVisible({ timeout: 60_000 })
      // Everything a screen reader is told, from every live region, as it is said.
      await page.evaluate(() => {
        const said: string[] = []
        Object.assign(window, { said })
        new MutationObserver((changes) => {
          for (const { target } of changes) {
            const region = (target instanceof Element ? target : target.parentElement)?.closest(
              '[aria-live], [role="status"], [role="alert"]'
            )
            const text = region?.textContent?.trim()
            if (text) said.push(text)
          }
        }).observe(document.body, { characterData: true, childList: true, subtree: true })
      })
      const said = () => page.evaluate(() => (window as unknown as { said: string[] }).said)

      await handle.focus()
      await page.keyboard.press('Enter')
      await expect.poll(said).toContain('Picked up Pin, position 2 of 2.')
      await page.keyboard.press('ArrowUp')
      await expect.poll(said).toContain('Pin moved to position 1 of 2.')
      await page.keyboard.press('Enter')
      await expect.poll(said).toContain('Pin placed at position 1 of 2.')
      // The library's own words wait half a second before they are said.
      await page.waitForTimeout(1_000)
      expect(
        (await said()).filter((text) => /[0-9a-f]{8}-[0-9a-f]{4}-|draggable|droppable/i.test(text))
      ).toEqual([])
    })
  }

  test('leads a failed Activate to the first blank the record still needs', async ({ page }) => {
    const root = await openStory(page, 'new-creature', 'Creature')

    await page.getByRole('button', { name: 'Activate', exact: true }).click()

    await expect(root.getByRole('textbox', { name: /^Name/ })).toBeFocused()
    await expect(root.getByText('Name is required.')).toBeVisible()
  })
})

test.describe('the authoring canvas on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('adds a part, fills it in two screens down, reorders by touch, and keeps it over a save and a reload', async ({
    page
  }) => {
    await page.goto(story('owned-feat-draft'))
    await expect(page.getByRole('region', { name: 'Grappler', exact: true })).toBeVisible({
      timeout: 60_000
    })
    await page.getByRole('button', { name: 'Open Features', exact: true }).tap()
    const features = page.getByRole('region', { name: 'Features', exact: true })
    await expect(features).toBeVisible()

    // Adding goes into what was added.
    await page.getByRole('button', { name: 'Add feature', exact: true }).tap()
    const added = page.getByRole('region', { name: /^Feature 3/ })
    await expect(added).toBeVisible()
    await added.getByRole('button', { name: 'Basic Info', exact: true }).tap()
    await added.getByRole('textbox', { name: /^Name/ }).fill('Hold Fast')

    await page.getByRole('button', { name: 'Back to Features', exact: true }).tap()
    await expect(features).toBeVisible()
    await expect
      .poll(() => featureOrder(page))
      .toEqual(['Reorder Advantage on Grappled Target', 'Reorder Pin', 'Reorder Hold Fast'])
    // Nothing on the screen is wider than the phone.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

    // A finger drags the last row's handle above the first.
    const from = await page
      .getByRole('button', { name: 'Reorder Hold Fast', exact: true })
      .boundingBox()
    const to = await page
      .getByRole('button', { name: 'Reorder Advantage on Grappled Target', exact: true })
      .boundingBox()
    if (!from || !to) throw new Error('The reorder handles are not on the screen.')
    const touch = await page.context().newCDPSession(page)
    const point = (y: number) => [{ x: from.x + from.width / 2, y }]
    const start = from.y + from.height / 2
    const end = to.y + 2
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(start) })
    await page.waitForTimeout(400)
    for (let step = 1; step <= 12; step += 1) {
      await touch.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: point(start + ((end - start) * step) / 12)
      })
      await page.waitForTimeout(40)
    }
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect
      .poll(() => featureOrder(page))
      .toEqual(['Reorder Hold Fast', 'Reorder Advantage on Grappled Target', 'Reorder Pin'])

    await page.getByRole('button', { name: 'More actions', exact: true }).tap()
    await page.getByRole('menuitem', { name: 'Save Draft', exact: true }).tap()
    await expect
      .poll(() => page.evaluate(() => sessionStorage.getItem('authoring-canvas-story-draft')))
      .toContain('Hold Fast')

    await page.reload()
    await page.getByRole('button', { name: 'Open Features', exact: true }).tap({ timeout: 60_000 })
    await expect
      .poll(() => featureOrder(page))
      .toEqual(['Reorder Hold Fast', 'Reorder Advantage on Grappled Target', 'Reorder Pin'])
  })
})
