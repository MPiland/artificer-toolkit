declare module 'vitest/browser' {
  interface BrowserCommands {
    saveMarketingCapture: (name: string) => Promise<void>
  }
}

/**
 * Saves the story's rendered page as `<name>.png` in the browser proof's evidence folder. It is a
 * no-op in Storybook itself, where there is no Vitest browser to take the shot.
 */
export async function saveMarketingCapture(name: string) {
  const { commands } = await import('vitest/browser').catch(() => ({ commands: null }))
  await document.fonts.ready
  await commands?.saveMarketingCapture(name)
}
