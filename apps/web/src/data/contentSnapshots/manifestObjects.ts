import type {
  ContentSnapshotHead,
  ContentSnapshotHeader,
  ContentSnapshotObjectRef,
  ContentSnapshotPart
} from '@artificer-toolkit/schema/api/contentSnapshots'

/** One object a manifest names, and whether the Worker serves it without a content token. */
export type ContentSnapshotLocation = {
  header: ContentSnapshotHeader
  ref: ContentSnapshotObjectRef
  isPublic: boolean
}

/** The heads both the Builder manifest and the catalogue manifest name. */
type ContentSnapshotManifestHeads = {
  sources: readonly { kind: 'PLATFORM' | 'USER'; head: ContentSnapshotHead | null }[]
  campaign?: { head: ContentSnapshotHead | null } | null
}

function headLocations(
  head: ContentSnapshotHead,
  isPublic: boolean,
  parts: readonly ContentSnapshotPart[]
): ContentSnapshotLocation[] {
  return Object.entries(head.kinds).flatMap(([kind, refs]) =>
    refs
      ? parts.map((part) => ({
          // `kinds` is keyed by the kind enum; `Object.entries` widens the key to string.
          header: {
            format: 3 as const,
            scope: head.scope,
            scopeId: head.scopeId,
            kind: kind as ContentSnapshotHeader['kind'],
            part
          },
          ref: refs[part],
          isPublic
        }))
      : []
  )
}

/**
 * The `parts` objects of a manifest's built heads: the Builder reads index and documents, the
 * lists their list parts. PLATFORM sources are public (ADR 0036 S3); USER sources and the Campaign
 * need the caller's content token.
 */
export function listContentSnapshotManifestObjects(
  manifest: ContentSnapshotManifestHeads,
  parts: readonly ContentSnapshotPart[]
): ContentSnapshotLocation[] {
  return [
    ...manifest.sources.flatMap((source) =>
      source.head ? headLocations(source.head, source.kind === 'PLATFORM', parts) : []
    ),
    ...(manifest.campaign?.head ? headLocations(manifest.campaign.head, false, parts) : [])
  ]
}

function someHead(
  manifest: ContentSnapshotManifestHeads,
  test: (head: ContentSnapshotHead) => boolean
): boolean {
  return [...manifest.sources.map((source) => source.head), manifest.campaign?.head].some(
    (head) => head !== null && head !== undefined && test(head)
  )
}

/** A head whose `revision` is ahead of `builtRevision` still serves its previous build. */
export function isContentSnapshotManifestUpdating(manifest: ContentSnapshotManifestHeads): boolean {
  return someHead(manifest, (head) => head.revision > head.builtRevision)
}

/**
 * A head whose latest build failed is not rebuilding, so its previous build may stay out of date
 * until the next publish. Surfaces show this instead of the updating notice.
 */
export function isContentSnapshotManifestPublishFailed(
  manifest: ContentSnapshotManifestHeads
): boolean {
  return someHead(manifest, (head) => head.buildFailed === true)
}
