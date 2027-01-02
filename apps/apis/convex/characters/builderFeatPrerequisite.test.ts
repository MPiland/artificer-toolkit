import { characterBuilderResolveInputSchema } from '@artificer-toolkit/schema/api/characterBuilderQueries'
import { SRD_CONTENT_SOURCE } from '@artificer-toolkit/source-data/srd/catalogue.js'
import { grappler } from '@artificer-toolkit/source-data/srd/feats/grappler.js'
import { expect, it } from 'vitest'
import { api } from '../_generated/api'
import { evaluateBuilderCandidate } from '../../tests/fixtures/builderEvaluation'
import { importedSubject, importSeededSubjects } from '../../tests/fixtures/publication'
import { readyCharacterFixture } from '../../tests/fixtures/readyCharacter'

const featChoice = {
  id: crypto.randomUUID(),
  label: 'Feat Training',
  description: 'Choose a feat.',
  availableAtLevel: 1,
  order: 0,
  grants: {
    feats: [
      {
        id: crypto.randomUUID(),
        grantKind: 'FEAT_GRANT' as const,
        selectionKind: 'CHOSEN' as const,
        scalingKind: 'NONE' as const,
        count: 1,
        selectionDuplicatePolicy: 'UNIQUE' as const,
        authoringModeKind: 'SELECTED' as const,
        featIds: [grappler.id],
        order: 0
      }
    ]
  }
}

it('offers Grappler blocked with its reason below Strength 13, and commits it only when met', async () => {
  const base = await readyCharacterFixture({ features: [featChoice] })
  await importSeededSubjects(base.t, {
    contentSourceId: SRD_CONTENT_SOURCE.id,
    subjects: [importedSubject({ subjectKind: 'FEAT', ...grappler, document: grappler })]
  })
  const { draft, character } = await base.createCharacter()
  const candidate = { expectedDraftId: draft.id, mode: 'create' as const, character }
  const resolve = async () =>
    (
      await evaluateBuilderCandidate(
        base.t,
        base.owner.caller,
        base.owner.userId,
        characterBuilderResolveInputSchema.parse(candidate)
      )
    ).resolve()
  const { abilities } = character.intent
  if (abilities.method !== 'STANDARD_ARRAY') throw new Error('Expected a standard array.')
  const strengthScores = abilities.assignments
  const setStrength = (strength: '15' | '8') => {
    abilities.assignments = strengthScores.map((assignment) =>
      assignment.ability === 'STRENGTH'
        ? { ...assignment, option: strength }
        : assignment.ability === 'CHARISMA'
          ? { ...assignment, option: strength === '15' ? '8' : '15' }
          : assignment
    )
  }

  setStrength('8')
  const blocked = (await resolve()).view.classes.selectedClasses[0]!.grantChoices[0]!
  expect(blocked.options).toEqual([
    {
      id: grappler.id,
      label: 'Grappler',
      disabled: true,
      disabledReason: 'Requires Strength 13 or higher'
    }
  ])
  character.intent.chosenGrantSelections = [
    {
      id: crypto.randomUUID(),
      grantId: blocked.grantId,
      source: blocked.source,
      timing: blocked.timing,
      targetIds: [grappler.id]
    }
  ]
  await expect(base.owner.caller.mutation(api.characters.commit.commit, candidate)).rejects.toThrow(
    'not ready to activate'
  )

  setStrength('15')
  const committed = await base.owner.caller.mutation(api.characters.commit.commit, candidate)
  expect(committed.character.intent.chosenGrantSelections).toEqual(
    character.intent.chosenGrantSelections
  )
  // The picked feat is held, not only named.
  expect(committed.character.intent.featureAcquisitions).toMatchObject([
    { featureId: grappler.id, source: { kind: 'FEAT', featId: grappler.id } }
  ])
}, 15_000)
