import type { AuthoredSubjectKindDto } from '@artificer-toolkit/schema/api/content'
import { useContentCatalogue } from '#app/data/contentSnapshots/useContentCatalogue'
import type { OwnedContentItem } from './CampaignContentGroup'

/**
 * The viewer's own homebrew in the Campaign's Game System, per content type. One call per type:
 * hooks cannot run in a loop, and each type reads its own catalogue parts.
 */
export function useOwnedCampaignContent(systemId: string, enabled: boolean) {
  const options = { enabled, source: 'OWNED', systemId } as const
  const byKind: Record<AuthoredSubjectKindDto, ReturnType<typeof useContentCatalogue>> = {
    BACKGROUND: useContentCatalogue('BACKGROUND', options),
    CLASS: useContentCatalogue('CLASS', options),
    CREATURE: useContentCatalogue('CREATURE', options),
    EQUIPMENT: useContentCatalogue('EQUIPMENT', options),
    FEAT: useContentCatalogue('FEAT', options),
    RACE: useContentCatalogue('RACE', options),
    SPELL: useContentCatalogue('SPELL', options),
    VEHICLE: useContentCatalogue('VEHICLE', options)
  }
  const catalogues = Object.values(byKind)
  return {
    isPending: enabled && catalogues.some((catalogue) => catalogue.isPending),
    isError: catalogues.some((catalogue) => catalogue.isError),
    itemsOf: (kind: AuthoredSubjectKindDto): readonly OwnedContentItem[] =>
      byKind[kind].items?.map(({ id, label }) => ({ id, label })) ?? []
  }
}
