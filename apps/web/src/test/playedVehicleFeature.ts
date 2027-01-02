import { featureDtoSchema } from '@artificer-toolkit/schema/features/feature'
import { unicorn } from '@artificer-toolkit/source-data/srd/creatures/unicorn.js'

const healingTouch = unicorn.features?.find(({ label }) => label.startsWith('Healing Touch'))
if (!healingTouch?.effects || !healingTouch.charges) throw new Error('Expected a limited heal.')
const { effects, charges } = healingTouch

/** A Vehicle feature that holds everything a feature can do in play. */
export const playedVehicleFeature = featureDtoSchema.parse({
  id: 'healing-prow',
  label: 'Healing Prow',
  description: 'The prow heals a creature that touches it.',
  order: 1,
  attributes: ['LIMITED_USE'],
  effects,
  charges,
  optionChoices: [{ level: 1, count: 1 }],
  options: [
    {
      id: 'healing-stern',
      order: 1,
      label: 'Healing Stern',
      description: 'The stern heals as well.',
      attributes: ['LIMITED_USE'],
      effects,
      charges
    }
  ]
})

/** What the Advanced form calls the parts of a feature that act in play. */
export const playedFeatureLabels = [
  'Attributes',
  'Effects',
  'Charges',
  'Option Choices',
  'Options',
  'Usage'
] as const
