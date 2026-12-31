import type { RangeAuthored } from '#authored'
import { LENGTH_UNIT_OPTIONS, RANGE_OPTIONS, RANGE_REGISTRY, SENSE_RANGE_KINDS } from '#core'
import { buildNodeMap } from '#utils'
import { MEASUREMENT_NODE_MAP } from './measurement.js'
import { createBreakpointScalingNodeMap } from './scaling.js'

const range = buildNodeMap<RangeAuthored>()

const RANGE_SCALING_NODE_MAP = createBreakpointScalingNodeMap(
  'rangeScaling',
  'Range Measurement',
  MEASUREMENT_NODE_MAP
)

/**
 * A measured range reads as its length, with its long range after a stroke and its close range
 * named: "80/320 ft, close 5 ft". Any other kind has only its name to read.
 */
const RANGE_SUMMARY = {
  summaryPattern:
    '[{rangeKind!DISTANCE} ]{amount}[/{longAmount}] {unit}[, close {closeAmount} {unit}]'
}

/**
 * An attack or effect range also carries a long range, a close range and level scaling; a sense
 * range does not.
 */
function createRangeNodeMap(
  mapId: string,
  rangeKindOptions: typeof RANGE_OPTIONS,
  withAttackRangeFields: boolean
) {
  return range.define(
    mapId,
    ({ map, cond, nodes }) => {
      map.clearWhenHidden(
        withAttackRangeFields ? ['amount', 'unit', 'longAmount', 'closeAmount'] : ['amount', 'unit']
      )
      const local = cond.local()
      const { selectSingle, number, groupObject } = nodes
      map
        .set(
          'rangeKind',
          selectSingle(
            ['rangeKind'],
            'Range Kind',
            {
              kind: 'INLINE_OPTIONS',
              options: rangeKindOptions
            },
            {
              order: 1,
              requiredIf: true
            }
          )
        )
        .set(
          'amount',
          number(['amount'], 'Amount', {
            order: 2,
            requiredIf: true,
            showIf: local.field(['rangeKind']).eq('DISTANCE')
          })
        )
        .set(
          'unit',
          selectSingle(
            ['unit'],
            'Unit',
            {
              kind: 'INLINE_OPTIONS',
              options: LENGTH_UNIT_OPTIONS
            },
            {
              order: 5,
              requiredIf: true,
              showIf: local.field(['rangeKind']).eq('DISTANCE')
            }
          )
        )
      if (!withAttackRangeFields) return
      map
        .set(
          'longAmount',
          number(['longAmount'], 'Long Range', {
            order: 3,
            showIf: local.field(['rangeKind']).eq('DISTANCE')
          })
        )
        .set(
          'closeAmount',
          number(['closeAmount'], 'Close Range', {
            order: 4,
            showIf: local.field(['rangeKind']).eq('DISTANCE')
          })
        )
        .set(
          'scaling',
          groupObject(['scaling'], 'Scaling', () => RANGE_SCALING_NODE_MAP, {
            presentation: 'inline',
            order: 6,
            showIf: local.field(['rangeKind']).eq('DISTANCE')
          })
        )
    },
    RANGE_SUMMARY
  )
}

export const RANGE_NODE_MAP = createRangeNodeMap('range', RANGE_OPTIONS, true)

export const SENSE_RANGE_NODE_MAP = createRangeNodeMap(
  'senseRange',
  SENSE_RANGE_KINDS.map((kind) => RANGE_REGISTRY[kind]),
  false
)
