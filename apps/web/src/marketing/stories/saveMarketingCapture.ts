import { waitFor } from 'storybook/test'

declare module 'vitest/browser' {
  interface BrowserCommands {
    saveMarketingCapture: (name: string) => Promise<void>
  }
}

const captureViewport = { width: 1440, height: 900 }

/**
 * Saves the story's rendered page as `<name>.png` in the browser proof's evidence folder, at a
 * desktop viewport and once every loading spinner has settled. It is a no-op in Storybook itself,
 * where there is no Vitest browser to take the shot.
 */
export async function saveMarketingCapture(name: string) {
  const browser = await import('vitest/browser').catch(() => null)
  if (!browser) return
  const original = { width: window.innerWidth, height: window.innerHeight }
  await browser.page.viewport(captureViewport.width, captureViewport.height)
  try {
    await waitFor(
      () => {
        if (document.querySelector('.mantine-Loader-root, [role="progressbar"]'))
          throw new Error('The page is still loading.')
      },
      { timeout: 20_000 }
    )
    await document.fonts.ready
    await browser.commands.saveMarketingCapture(name)
  } finally {
    await browser.page.viewport(original.width, original.height)
  }
}
