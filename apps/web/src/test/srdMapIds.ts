import type { srdBaselineContent } from '@artificer-toolkit/source-data/srd/index.js'

/** The node map that authors each kind of SRD record. */
export const SRD_MAP_IDS = {
  backgrounds: 'background',
  classes: 'class',
  creatures: 'creature',
  equipment: 'equipment',
  feats: 'feat',
  races: 'race',
  spells: 'spell',
  vehicles: 'vehicle'
} satisfies Record<keyof typeof srdBaselineContent.subjects, string>
