import type { FeatAuthored } from '@artificer-toolkit/shared'
import type { ModifierGrantAuthored } from '@artificer-toolkit/shared/authored'
import { SRD_SYSTEM_ID, SRD_USER_ID } from '@artificer-toolkit/source-data/srd/vocabulary.js'

import { concentrationSaveRestriction } from './concentrationSaveItem.js'
import { testUuid } from './dnd5eSrdEncounter.js'

/** A homebrew feat that changes the Constitution saves its holder makes to keep Concentration. */
export function steadyFocusFeat(
  change: Pick<ModifierGrantAuthored, 'modifierKind' | 'payload'>
): FeatAuthored {
  const modifier = {
    id: testUuid(0x5e3),
    grantKind: 'MODIFIER_GRANT',
    selectionKind: 'GRANTED',
    valueDomainCode: 'SAVING_THROW_MODIFIER',
    domain: { ability: 'CONSTITUTION' },
    ...change,
    scope: 'GLOBAL',
    order: 1,
    restrictions: concentrationSaveRestriction(testUuid(0x5e4))
  } as ModifierGrantAuthored
  return {
    id: testUuid(0x5e1),
    systemId: SRD_SYSTEM_ID,
    userId: SRD_USER_ID,
    label: 'Steady Focus',
    description: 'You are hard to distract from a spell you concentrate on.',
    grants: { modifiers: [modifier] }
  }
}
