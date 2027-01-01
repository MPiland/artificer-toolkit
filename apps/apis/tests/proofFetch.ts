import { retryRefusedQueries } from '../src/refusedQueryRetry'

let retries = 0

/**
 * The transport of every proof's `ConvexHttpClient`. A proof that repeated a refused query prints how
 * many at its end, so a memory regression shows as a rising count instead of staying hidden.
 */
export const proofFetch = retryRefusedQueries(() => {
  retries += 1
  if (retries === 1)
    process.once('exit', () => {
      console.log(`Queries repeated after an IsolateNotClean refusal: ${retries}`)
    })
})
