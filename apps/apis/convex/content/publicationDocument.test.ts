import { expect, it } from 'vitest'
import { classAuthoredDtoSchema } from '@artificer-toolkit/schema/subjects/class'
import { srdClasses } from '@artificer-toolkit/source-data/srd/classes/index.js'
import { parsePublicationDocument, refuseInvalidFields } from './publicationDocument'

function expectSameParse(input: unknown) {
  const expected = classAuthoredDtoSchema.safeParse(input)
  if (expected.success) {
    expect(parsePublicationDocument('CLASS', input).document).toEqual(expected.data)
    return
  }
  expect(() => parsePublicationDocument('CLASS', input)).toThrowError(
    expect.objectContaining({ issues: expected.error.issues })
  )
}

it('preserves normalized SRD base and subclass class documents', () => {
  for (const source of srdClasses) {
    expectSameParse({ ...source, unknownProperty: 'discard me' })
  }
})

it('preserves exact class validation errors for malformed documents', () => {
  const subclass = srdClasses.find((source) => source.category === 'SUBCLASS')!
  const malformedNestedFeature = {
    ...subclass,
    features: [{ ...subclass.features?.[0], label: 7 }]
  }
  const malformedDiscriminant = { ...srdClasses[0], category: 'INVALID' }
  const missingSubclassParent = { ...subclass, parentClassId: undefined }
  const disallowedSubclassSelectionLevel = { ...subclass, subclassSelectionLevel: 3 }

  for (const input of [
    malformedDiscriminant,
    missingSubclassParent,
    malformedNestedFeature,
    disallowedSubclassSelectionLevel
  ]) {
    expect(classAuthoredDtoSchema.safeParse(input).success).toBe(false)
    expectSameParse(input)
  }
})

it('refuses a Class at the field its own category got wrong', () => {
  for (const category of ['BASE', 'SUBCLASS']) {
    const source = srdClasses.find((item) => item.category === category && item.features?.length)!
    const input = { ...source, features: [{ ...source.features![0], label: 7 }] }

    expect(() => refuseInvalidFields(() => parsePublicationDocument('CLASS', input))).toThrow(
      expect.objectContaining({
        data: {
          code: 'PUBLICATION_INVALID',
          issues: [expect.objectContaining({ path: ['features', 0, 'label'] })]
        }
      })
    )
  }
})

it('tells the author a value is missing or wrong without the schema wording', () => {
  const source = srdClasses.find((item) => item.features?.length)!
  const input = { ...source, features: [{ ...source.features![0], label: null, description: 42 }] }

  expect(() =>
    refuseInvalidFields((context) => parsePublicationDocument('CLASS', input, context))
  ).toThrow(
    expect.objectContaining({
      data: {
        code: 'PUBLICATION_INVALID',
        issues: expect.arrayContaining([
          expect.objectContaining({
            path: ['features', 0, 'label'],
            message: 'This field is required.'
          }),
          expect.objectContaining({
            path: ['features', 0, 'description'],
            message: "This value isn't valid here."
          })
        ])
      }
    })
  )
})
