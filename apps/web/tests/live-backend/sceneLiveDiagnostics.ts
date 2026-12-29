/** Reads a departed player's still-open subscriptions or reload retry; the Campaign is gone for them (D81, D87). */
const departedPlayerReads =
  '(?:campaigns\\/(?:queries:get|sessions:get)|encounters\\/(?:activeReads:active|projectionReads:(?:list|pendingPrepared)|pendingReads:pendingRuleOccurrence|sceneBindings:get)|scenes\\/(?:presentations:get|recipientReads:header|showings:current))'
/** A Campaign-not-found domain rejection reaches the console as its ConvexError data (JSON, key order not relied on). */
const campaignNotFound =
  'Server Error\\nUncaught ConvexError: \\{[^\\n]*"reason":\\s*"CAMPAIGN_NOT_FOUND"[^\\n]*\\}'
/** The browser console's rendering of a failed query. */
const consoleDeparture = new RegExp(
  `^player verify departed player refusal: console (?:(?:Convex)?Error: )?\\[CONVEX Q\\(${departedPlayerReads}\\)\\](?: \\[Request ID: [a-f0-9]+\\])? ${campaignNotFound}(?:\\n\\s+(?:Called by client|at [^\\n]+))*\\s*$`
)
/** The sync socket's `QueryFailed` frame, labelled with the query's name; it may carry the throw's stack frames. */
const socketDeparture = new RegExp(
  `^player verify departed player refusal: ${departedPlayerReads}: \\[Request ID: [a-f0-9]+\\] ${campaignNotFound}(?:\\n\\s+at [^\\n]+)*\\n+$`
)

/** The room's rejoin asks for a ticket through an action, whose rejection the backend wraps once more. */
const ticketDeparture =
  /^player verify departed player refusal: console \[CONVEX A\(liveSessions\/tickets:issue\)\] \[Request ID: [a-f0-9]+\] Server Error\nUncaught ConvexError: (?:Uncaught ConvexError: )?\{[^\n]*"reason":\s*"CAMPAIGN_NOT_FOUND"/

/** Only failures deliberately caused by the offline and departure assertions are expected. */
export function isExpectedSceneLiveDiagnostic(entry: string, tabletopPath: string): boolean {
  if (
    entry.startsWith('player change while player disconnected: console WebSocket connection to ') &&
    /'wss?:\/\/[^'/]+\/api\/[^'/]+\/sync'/.test(entry) &&
    entry.includes('net::ERR_INTERNET_DISCONNECTED')
  )
    return true
  if (
    /^(owner|player) change while player disconnected: console \[CONVEX A\(scenes\/recipientActions:entities\)\]/.test(
      entry
    ) &&
    entry.includes('Uncaught Error: Live Scene snapshot changed before recipient hydration.')
  )
    return true
  if (consoleDeparture.test(entry) || socketDeparture.test(entry) || ticketDeparture.test(entry))
    return true
  if (!entry.startsWith('player verify departed player refusal: ')) return false
  return (
    entry === `player verify departed player refusal: response 404 ${tabletopPath}` ||
    entry ===
      'player verify departed player refusal: console Failed to load resource: the server responded with a status of 404 ()'
  )
}
