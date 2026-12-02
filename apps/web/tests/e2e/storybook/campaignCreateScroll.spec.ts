import { expect, test, type Page } from '@playwright/test'

const storyUrl = '/iframe.html?id=campaigns-create-page--in-app-shell&viewMode=story'
const viewports = {
  desktop: { width: 1280, height: 600 },
  phone: { width: 375, height: 667 }
}

async function openCreatePage(page: Page) {
  await page.goto(storyUrl)
  await expect(page.getByRole('heading', { name: 'Create a Campaign', level: 1 })).toBeVisible({
    timeout: 30_000
  })
}

async function chooseSystemAndCatalogue(page: Page) {
  await page.getByLabel(/^Campaign name/).fill('Scroll check')
  await page.getByRole('combobox', { name: /^Game System/ }).click()
  await page.getByRole('option', { name: 'Story System' }).click()
  await page.getByRole('combobox', { name: /^Primary Rules Catalogue/ }).click()
  await page.getByRole('option', { name: 'Story Rules Catalogue' }).click()
}

for (const [name, viewport] of Object.entries(viewports)) {
  test.describe(`Create a Campaign page at ${name} size`, () => {
    test.use({ viewport })

    test('scrolls to the Create Campaign and Cancel buttons by wheel and keyboard', async ({
      page
    }) => {
      await openCreatePage(page)
      const create = page.getByRole('button', { name: 'Create Campaign' })
      const cancel = page.getByRole('link', { name: 'Cancel' })
      const taller = await page
        .getByTestId('app-shell-main')
        .evaluate((element) => element.scrollHeight > element.clientHeight)
      expect(taller, 'the form is taller than the viewport').toBe(true)

      await expect(create).not.toBeInViewport()
      await page.mouse.move(viewport.width / 2, viewport.height / 2)
      await page.mouse.wheel(0, 5000)
      await expect(create).toBeInViewport()
      await expect(cancel).toBeInViewport()

      await chooseSystemAndCatalogue(page)
      await page.mouse.wheel(0, -5000)
      await expect(create).not.toBeInViewport()
      await page.getByLabel(/^Campaign name/).focus()
      for (let step = 0; step < 60; step += 1) {
        if (await create.evaluate((element) => element === document.activeElement)) break
        await page.keyboard.press('Tab')
      }
      await expect(create).toBeFocused()
      await expect(create).toBeInViewport()
    })

    test('clicks Create Campaign after scrolling it into view', async ({ page }) => {
      await openCreatePage(page)
      await chooseSystemAndCatalogue(page)
      const create = page.getByRole('button', { name: 'Create Campaign' })
      await create.scrollIntoViewIfNeeded()
      await expect(create).toBeInViewport()
      await expect(create).toBeEnabled()
      await create.click()
      await expect(page.getByText('The story deployment refuses Campaign creation.')).toBeVisible()
    })
  })
}
