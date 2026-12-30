import type {
  SpellAuthoringInputDto,
  SpellAuthoredDto
} from '@artificer-toolkit/schema/subjects/spell'

/** A spell being written: level and casting time stay blank until the author chooses them. */
export type SpellFormValues = Omit<SpellAuthoringInputDto, 'level' | 'castingTime'> & {
  level?: SpellAuthoringInputDto['level']
  castingTime?: Partial<SpellAuthoringInputDto['castingTime']>
}

export function createEmptySpell({ systemId }: { systemId: string }): SpellFormValues {
  return {
    kind: 'SPELL',
    id: crypto.randomUUID(),
    label: '',
    status: 'DRAFT',
    description: '',
    classIds: [],
    magicSchoolId: '',
    attributes: [],
    components: [],
    effects: [],
    systemId
  }
}

export function normalizeSpellForSubmit(
  spell: SpellFormValues | SpellAuthoredDto
): SpellFormValues {
  const amount = spell.castingTime?.amount

  return {
    ...spell,
    label: spell.label.trim(),
    description: spell.description ?? '',
    magicSchoolId: spell.magicSchoolId,
    systemId: spell.systemId,
    castingTime: spell.castingTime && {
      ...spell.castingTime,
      amount: amount || amount === 0 ? Number(amount) : undefined
    },
    classIds: spell.classIds ?? [],
    attributes: spell.attributes ?? [],
    components: spell.components ?? [],
    materialDescription: spell.components?.includes('MATERIAL')
      ? spell.materialDescription
      : undefined,
    effects: spell.effects ?? []
  }
}
