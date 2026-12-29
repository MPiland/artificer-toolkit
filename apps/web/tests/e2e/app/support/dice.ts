import { expect, type Page } from '@playwright/test'

/** Lets a test read what a WebGL canvas last drew; browsers otherwise discard it after each frame. */
export async function keepWebGLPixels(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      options?: object
    ) {
      return getContext.call(
        this,
        type,
        type.startsWith('webgl') ? { ...options, preserveDrawingBuffer: true } : options
      )
    } as typeof getContext
  })
}

/**
 * Rolls the manual roller's default d20 and reads the result the moment it shows: it leaves after a
 * short hold, so the value, the die canvas under it and that canvas's pixels are read in one step.
 * Then requires the roll history to record the same value.
 */
export async function rollDefaultD20(page: Page) {
  await page.getByRole('button', { name: 'Open manual dice roller', exact: true }).click()
  await page.getByRole('button', { name: 'Roll', exact: true }).click()
  const shown = await page.waitForFunction(() => {
    const result = [...document.querySelectorAll('[aria-live="polite"]')].find((element) =>
      [...element.querySelectorAll('small')].some((label) => label.textContent === 'd20')
    )
    if (!result) return null
    const value = Number(result.querySelector('strong')?.textContent)
    const summary = [...result.querySelectorAll('strong')].at(-1)?.textContent
    const canvas = result.parentElement?.querySelector('canvas')
    if (!canvas) return { value, summary, canvasPixels: null }
    const copy = document.createElement('canvas')
    copy.width = canvas.width
    copy.height = canvas.height
    const context = copy.getContext('2d')!
    context.drawImage(canvas, 0, 0)
    const { data } = context.getImageData(0, 0, copy.width, copy.height)
    let canvasPixels = 0
    for (let alpha = 3; alpha < data.length; alpha += 4) if (data[alpha]! > 0) canvasPixels += 1
    return { value, summary, canvasPixels }
  })
  const result = (await shown.jsonValue())!
  expect(result.value).toBeGreaterThanOrEqual(1)
  expect(result.value).toBeLessThanOrEqual(20)
  expect(result.summary).toBe(`Rolled ${result.value}`)

  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Open roll history', exact: true }).click()
  const history = page.getByRole('dialog', { name: 'Roll history' })
  await expect(history.getByRole('article').last()).toContainText(`Rolled ${result.value}`)
  await page.keyboard.press('Escape')
  await expect(history).toBeHidden()
  console.log(
    `Dice journey: d20 showed ${result.value}, ${result.canvasPixels === null ? 'still, no canvas' : `over ${result.canvasPixels} die pixels`}`
  )
  return result
}
