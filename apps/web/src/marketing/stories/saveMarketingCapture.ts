import { waitFor } from 'storybook/test'

declare module 'vitest/browser' {
  interface BrowserCommands {
    saveMarketingCapture: (
      name: string,
      size: { width: number; height: number | 'page' },
      crop: MarketingCrop
    ) => Promise<void>
  }
}

/**
 * What a capture leaves out: selectors removed from the layout before the map is fitted
 * (`collapse`), the layout rules that give the freed space back (`layout`), selectors hidden in
 * place (`hide`), and one element to shoot instead of the page.
 */
type MarketingCrop = { collapse?: string[]; layout?: string; hide?: string[]; element?: string }

/**
 * Saves the story's rendered page as `<name>.png` in the browser proof's evidence folder, once
 * every loading spinner and the live table's connection notice have settled. The Vitest browser
 * command sizes the frame (1440 x 900 by default) and the config sets the pixel density (2). It is a no-op in Storybook itself,
 * where there is no Vitest browser to take the shot.
 */
export async function saveMarketingCapture(
  name: string,
  size: { width: number; height: number | 'page' } = { width: 1440, height: 900 },
  crop: MarketingCrop = {}
) {
  const browser = await import('vitest/browser').catch(() => null)
  if (!browser) return
  await waitFor(
    () => {
      if (document.querySelector('.mantine-Loader-root'))
        throw new Error('The page is still loading.')
      if (document.body.textContent?.includes('Connecting to the table'))
        throw new Error('The live table is still connecting.')
    },
    { timeout: 20_000 }
  )
  await document.fonts.ready
  await browser.commands.saveMarketingCapture(name, size, crop)
}
