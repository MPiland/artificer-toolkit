/**
 * Convex refuses a request with this code when the isolate it picked has too little free memory. The
 * browser's Convex client recovers by itself; `ConvexHttpClient` does not.
 */
const ISOLATE_REFUSAL_CODE = 'IsolateNotClean'
const MAX_RETRIES = 2
const RETRY_WAIT_MS = 50
/**
 * Queries only: a refused query is known not to have run, and no refused mutation or action has been
 * observed over HTTP. The second path serves `consistentQuery`, which server rendering reads with.
 */
const QUERY_PATHS = new Set(['/api/query', '/api/query_at_ts'])

async function isIsolateRefusal(response: Response): Promise<boolean> {
  if (response.ok) return false
  const body: unknown = await response
    .clone()
    .json()
    .catch(() => null)
  return (
    typeof body === 'object' &&
    body !== null &&
    'code' in body &&
    body.code === ISOLATE_REFUSAL_CODE
  )
}

/** A `fetch` for `ConvexHttpClient` that retries a refused query twice and reports each retry. */
export function retryRefusedQueries(onRetry: () => void): typeof globalThis.fetch {
  return async (input, init) => {
    const retries =
      typeof input === 'string' && QUERY_PATHS.has(new URL(input).pathname) ? MAX_RETRIES : 0
    for (let retry = 0; ; retry++) {
      const response = await fetch(input, init)
      if (retry === retries || !(await isIsolateRefusal(response))) return response
      onRetry()
      const wait = RETRY_WAIT_MS * (retry + 1) * (1 + Math.random())
      await new Promise((resolve) => setTimeout(resolve, wait))
    }
  }
}
