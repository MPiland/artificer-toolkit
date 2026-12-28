import { errorMessage } from '#app/lib/errorMessage'

const reloadedErrorKey = 'stale-build-reload'

// Chromium, Firefox and Safari wordings, then Vite's error for a route's missing stylesheet.
const missingBuildFile =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS/i

/**
 * Whether reloading can fix this error: a deploy removes the previous build's hashed files, so a tab
 * opened before it cannot load routes it has not visited yet. The same file failing again after a
 * reload is a real outage, so each error reloads the tab only once.
 */
export function canReloadStaleBuild(error: unknown): error is Error {
  if (typeof window === 'undefined' || !(error instanceof Error)) return false
  if (!missingBuildFile.test(errorMessage(error))) return false
  try {
    return sessionStorage.getItem(reloadedErrorKey) !== errorMessage(error)
  } catch {
    // Without storage a reload cannot be remembered, and could repeat forever.
    return false
  }
}

export function reloadStaleBuild(error: Error) {
  sessionStorage.setItem(reloadedErrorKey, errorMessage(error))
  window.location.reload()
}
