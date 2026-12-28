const reloadedErrorKey = 'stale-build-reload'

// Chromium, Firefox and Safari wordings, then Vite's error for a route's missing stylesheet.
const missingBuildFile =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS/i

/**
 * Whether reloading can fix this error: a deploy removes the previous build's hashed files, so a tab
 * opened before it cannot load routes it has not visited yet. The same file failing again after a
 * reload is a real outage, so each error reloads the tab only once.
 */
export function canReloadStaleBuild(error: Error): boolean {
  if (typeof window === 'undefined' || !missingBuildFile.test(error.message)) return false
  try {
    return sessionStorage.getItem(reloadedErrorKey) !== error.message
  } catch {
    // Without storage a reload cannot be remembered, and could repeat forever.
    return false
  }
}

export function reloadStaleBuild(error: Error) {
  sessionStorage.setItem(reloadedErrorKey, error.message)
  window.location.reload()
}
