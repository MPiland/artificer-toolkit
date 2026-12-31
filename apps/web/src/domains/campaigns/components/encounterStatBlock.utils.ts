import type { EncounterGmActorDto } from '@artificer-toolkit/schema/api/encounters'
import type { SpeedDto } from '@artificer-toolkit/schema/shared/speed'
import type { SystemAuthoredDto } from '@artificer-toolkit/schema/vocabulary/system'
import {
  printCreatureSenses,
  printDamageDefenses,
  type DamageDefenseKind
} from '@artificer-toolkit/shared/core'

type StatBlock = NonNullable<EncounterGmActorDto['statBlock']>
type Vocabulary =
  | Pick<SystemAuthoredDto, 'damageTypes' | 'conditionTypes' | 'senses'>
  | null
  | undefined

function labelFor(id: string, entries: readonly { id: string; label: string }[] | undefined) {
  return entries?.find((entry) => entry.id === id)?.label ?? id
}

/** The stat block's Senses as printed ("darkvision 60 ft."), named by the System's Sense labels. */
export function encounterStatBlockSenses(statBlock: StatBlock, vocabulary: Vocabulary): string[] {
  return printCreatureSenses(statBlock.senses, (id) => labelFor(id, vocabulary?.senses))
}

/** The stat block's defense rows with vocabulary labels. */
export function encounterStatBlockDefenses(
  statBlock: StatBlock,
  vocabulary: Vocabulary
): { label: string; value: string }[] {
  const damageDefenses = (kind: DamageDefenseKind) =>
    printDamageDefenses(statBlock.damageDefenses, kind, (id) =>
      labelFor(id, vocabulary?.damageTypes)
    )
  return [
    { label: 'Vulnerable', value: damageDefenses('VULNERABILITY') },
    { label: 'Resistant', value: damageDefenses('RESISTANCE') },
    { label: 'Immune', value: damageDefenses('IMMUNITY') },
    {
      label: 'Condition immune',
      value: statBlock.conditionImmunities
        .map((id) => labelFor(id, vocabulary?.conditionTypes))
        .join(', ')
    }
  ].filter((entry) => entry.value.length > 0)
}

export function formatSpeedList(speeds: readonly SpeedDto[]): string {
  if (!speeds.length) return '—'
  return speeds
    .map(({ amount, unit }) => `${amount} ${unit === 'FEET' ? 'ft.' : unit.toLowerCase()}`)
    .join(', ')
}
