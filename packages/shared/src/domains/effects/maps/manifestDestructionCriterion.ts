import type { AllUnionFields } from 'type-fest'
import type { ManifestDestructionCriterionAuthored } from '#authored'
import { MANIFEST_SPELL_CAPABILITY_OPTIONS } from '#authored'
import { buildNodeMap, type NodeMap } from '#utils'
import { inlineOptions } from './inlineOptions.js'

type ManifestDestructionCriterionNode = AllUnionFields<ManifestDestructionCriterionAuthored>

import { SYSTEM_FIELD_AUTHORING } from '../../../utils/authoringSchema.js'
const MANIFEST_DESTRUCTION_KIND_OPTIONS = [
  { code: 'DAMAGE_THRESHOLD', label: 'Damage Threshold' },
  { code: 'STRONG_WIND', label: 'Strong Wind' },
  { code: 'WIND_SPEED', label: 'Wind Speed' },
  { code: 'SPELL_CAPABILITY', label: 'Spell Capability' },
  { code: 'NAMED_OBJECT', label: 'Named Object' }
] as const

const manifestDestructionCriterion = buildNodeMap<ManifestDestructionCriterionNode>()

export const MANIFEST_DESTRUCTION_CRITERION_NODE_MAP: NodeMap<ManifestDestructionCriterionNode> =
  manifestDestructionCriterion.define(
    'manifestDestructionCriterion',
    ({ map, nodes, cond, data }) => {
      map.clearWhenHidden([
        'damageTypeId',
        'amount',
        'capability',
        'minimumSpellLevel',
        'exampleSpellIds',
        'objectLabel'
      ])
      const { text, number, selectSingle, selectMulti } = nodes
      const local = cond.local()
      const { table } = data

      map
        .set('id', text(['id'], 'ID', SYSTEM_FIELD_AUTHORING))
        .set('order', number(['order'], 'Order', { ...SYSTEM_FIELD_AUTHORING, requiredIf: true }))
        .set(
          'kind',
          selectSingle(['kind'], 'Criterion', inlineOptions(MANIFEST_DESTRUCTION_KIND_OPTIONS), {
            requiredIf: true
          })
        )
        .set(
          'damageTypeId',
          selectSingle(
            ['damageTypeId'],
            'Damage Type',
            {
              kind: 'DATA',
              relationship: table('damage_types', { selectColumns: ['id', 'label', 'description'] })
            },
            {
              requiredIf: true,
              showIf: local.field(['kind']).eq('DAMAGE_THRESHOLD')
            }
          )
        )
        .set(
          'amount',
          number(['amount'], 'Minimum Damage', {
            constraints: { minimum: 0 },
            requiredIf: true,
            showIf: local.field(['kind']).eq('DAMAGE_THRESHOLD')
          })
        )
        .set(
          'minimumMilesPerHour',
          number(['minimumMilesPerHour'], 'Minimum Wind Speed (mph)', {
            constraints: { minimum: 0.01 },
            requiredIf: true,
            showIf: local.field(['kind']).eq('WIND_SPEED')
          })
        )
        .set(
          'afterRounds',
          number(['afterRounds'], 'Disperses After Rounds', {
            constraints: { minimum: 1 },
            requiredIf: true,
            showIf: local.field(['kind']).eq('WIND_SPEED')
          })
        )
        .set(
          'capability',
          selectSingle(
            ['capability'],
            'Spell Capability',
            inlineOptions(MANIFEST_SPELL_CAPABILITY_OPTIONS),
            {
              requiredIf: true,
              showIf: local.field(['kind']).eq('SPELL_CAPABILITY')
            }
          )
        )
        .set(
          'minimumSpellLevel',
          number(['minimumSpellLevel'], 'Minimum Spell Level', {
            constraints: { minimum: 0, maximum: 9 },
            requiredIf: true,
            showIf: local.field(['kind']).eq('SPELL_CAPABILITY')
          })
        )
        .set(
          'exampleSpellIds',
          selectMulti(
            ['exampleSpellIds'],
            'Example Spells',
            {
              kind: 'DATA',
              relationship: table('spells', { selectColumns: ['id', 'label'] })
            },
            { showIf: local.field(['kind']).eq('SPELL_CAPABILITY') }
          )
        )
        .set(
          'objectLabel',
          text(['objectLabel'], 'Object', {
            requiredIf: true,
            showIf: local.field(['kind']).eq('NAMED_OBJECT')
          })
        )
    }
  )
