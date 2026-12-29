import { describe, expect, it } from 'vitest'
import { PATH_CODES_BY_TRIGGER } from '@artificer-toolkit/shared/core'
import { srdBaselineContent } from './index.js'

// SRD records that use a code `PATH_CODES_BY_TRIGGER` does not list. The editors keep the value,
// disabled, rather than dropping it; anything new here needs a decision about the table.
const RECORDED_EXCEPTIONS = [
  'ACTIVATED PASSIVE',
  'MELEE_WEAPON_ATTACK ON_USE',
  'SAVING_THROW ON_USE'
]

describe('SRD outcome paths', () => {
  it('steps outside PATH_CODES_BY_TRIGGER only where recorded', () => {
    const exceptions = new Set<string>()
    let checked = 0
    const visit = (value: unknown) => {
      if (typeof value !== 'object' || value === null) return
      const record = value as {
        invocation?: { triggerCode?: keyof typeof PATH_CODES_BY_TRIGGER }
        paths?: readonly { pathCode: string }[]
      }
      const trigger = record.invocation?.triggerCode
      if (trigger && record.paths) {
        for (const { pathCode } of record.paths) {
          checked += 1
          const allowed: readonly string[] = PATH_CODES_BY_TRIGGER[trigger]
          if (!allowed.includes(pathCode)) exceptions.add(`${trigger} ${pathCode}`)
        }
      }
      Object.values(value).forEach(visit)
    }
    for (const records of Object.values(srdBaselineContent.subjects)) {
      records.forEach(visit)
    }

    expect(checked).toBeGreaterThan(100)
    expect([...exceptions].sort()).toEqual(RECORDED_EXCEPTIONS)
  })
})
