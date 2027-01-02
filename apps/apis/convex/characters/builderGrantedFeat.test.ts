import { SRD_SKILLS } from '@artificer-toolkit/source-data/srd/vocabulary.js'
import { expect, it } from 'vitest'
import { api } from '../_generated/api'
import { featTraining, skillFeat } from '../../tests/fixtures/grantedFeats'
import { fixture } from '../../tests/fixtures/characters'
import { readyCharacterFixture } from '../../tests/fixtures/readyCharacter'

it('commits an automatic feat onto the Sheet, and lets go of it when its author deletes it', async () => {
  const skill = SRD_SKILLS[0]!
  const existing = await fixture()
  const feat = skillFeat(existing.owner.userId, skill)
  const { owner, createCharacter } = await readyCharacterFixture(
    { features: [featTraining(feat.id)] },
    undefined,
    existing
  )
  const saved = await owner.caller.mutation(api.content.drafts.save, {
    subjectKind: 'FEAT',
    subjectId: feat.id,
    systemId: feat.systemId,
    label: feat.label,
    payload: JSON.parse(JSON.stringify(feat))
  })
  if (!saved.updatedAt) throw new Error('Missing Feat draft timestamp.')
  await owner.caller.mutation(api.content.publication.publishDraft, {
    subjectKind: 'FEAT',
    subjectId: feat.id,
    expectedDraftUpdatedAt: saved.updatedAt
  })

  const { draft, character } = await createCharacter()
  const committed = await owner.caller.mutation(api.characters.commit.commit, {
    expectedDraftId: draft.id,
    mode: 'create',
    character
  })
  const held = committed.character.intent.featureAcquisitions
  expect(held).toMatchObject([
    { featureId: feat.id, source: { kind: 'FEAT', featId: feat.id }, timing: { kind: 'IMMEDIATE' } }
  ])
  const proficiencyOnSheet = async () =>
    (
      await owner.caller.query(api.characters.sheet.get, { id: character.id })
    )?.overview.skills.find((row) => row.skillId === skill.id)?.proficiency
  expect(await proficiencyOnSheet()).toBe('FULL')

  /** Opens the active Character in the Builder and commits it as it stands. */
  async function recommit() {
    const edit = await owner.caller.mutation(api.characters.drafts.create, {
      id: character.id,
      systemId: character.systemId
    })
    const again = await owner.caller.mutation(api.characters.commit.commit, {
      expectedDraftId: edit.id,
      mode: 'edit',
      character: edit.payload.character
    })
    return again.character.intent.featureAcquisitions
  }
  expect(await recommit()).toEqual(held)

  await owner.caller.mutation(api.content.deletion.deleteActive, {
    subjectKind: 'FEAT',
    subjectId: feat.id
  })
  const after = await owner.caller.query(api.characters.builder.activeCharacter, {
    id: character.id
  })
  // The class still names the feat; without it the Character stays playable and can be saved.
  expect(after).toMatchObject({ status: 'ACTIVE', intent: { featureAcquisitions: [] } })
  expect(await proficiencyOnSheet()).toBe('NONE')
  expect(await recommit()).toEqual([])
}, 30_000)
