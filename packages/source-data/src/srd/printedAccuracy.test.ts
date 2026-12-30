import { describe, expect, it } from 'vitest'
import * as S from './creatures/shared.js'
import { conditionTypeId } from './equipment/shared.js'
import { srdBaselineContent } from './index.js'
import { SRD_ABILITY_DEFINITION_IDS } from './vocabulary.js'

/**
 * RULES-3.T1. A few checks that compare what an SRD record prints with what its effects author, each
 * narrow enough to hold over the whole corpus. A record that fails one is fixed, or listed in
 * `EXCEPTIONS` with the reason its authoring is right. A listing that no longer matches a finding
 * fails too, so the list cannot outlive its reason.
 *
 * A GM ruling (manual adjudication) on the record covers a printed clause about how an effect ends:
 * the check cannot read which clause a ruling stores, so it accepts any.
 */
type Node = Record<string, unknown>
type Unit = { key: string; label: string; text: string; node: Node; effects: unknown[] }
type Finding = { check: string; key: string; detail: string }

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** Every record that prints a description and authors effects, keyed by its labels from the subject down. */
function unitsOf(node: unknown, path: readonly string[], found: Unit[]): Unit[] {
  if (Array.isArray(node)) {
    for (const child of node) unitsOf(child, path, found)
    return found
  }
  if (!isNode(node)) return found
  const here =
    typeof node.label === 'string' && node.label !== path.at(-1) ? [...path, node.label] : path
  if (
    typeof node.description === 'string' &&
    typeof node.label === 'string' &&
    Array.isArray(node.effects) &&
    node.effects.length > 0
  )
    found.push({
      key: here.join(' > '),
      label: node.label,
      text: node.description
        .replace(/<[^>]+>/g, ' ')
        .replace(/&[a-z]+;/g, ' ')
        .replace(/\s+/g, ' '),
      node,
      effects: node.effects
    })
  for (const [name, child] of Object.entries(node))
    if (name !== 'effects') unitsOf(child, here, found)
  return found
}

const units = Object.entries(srdBaselineContent.subjects).flatMap(([collection, records]) =>
  unitsOf(records, [collection], [])
)

function nodesOf(node: unknown, found: Node[] = []): Node[] {
  if (Array.isArray(node)) for (const child of node) nodesOf(child, found)
  else if (isNode(node)) {
    found.push(node)
    for (const child of Object.values(node)) nodesOf(child, found)
  }
  return found
}

const ABILITY_NAMES = new Map(
  Object.entries(SRD_ABILITY_DEFINITION_IDS).map(([code, id]) => [id, code.toLowerCase()])
)
const RECHARGE_RULES: Record<string, string> = {
  '4': S.DND5E_RECHARGE_4_LIFECYCLE_DEFINITION_ID,
  '5': S.DND5E_RECHARGE_5_LIFECYCLE_DEFINITION_ID,
  '6': S.DND5E_RECHARGE_6_LIFECYCLE_DEFINITION_ID
}
const PRONE = conditionTypeId('PRONE')

const REPEAT_SAVE =
  /\brepeat(?:s|ing)? (?:the|this|its) (?:saving throw|save)\b|\b(?:another|a new) \w+ saving throw\b/i
const WAKE_ACTION = /\baction to (?:wake|shake|slap)\b/i

const hasRuling = (nodes: readonly Node[]) =>
  nodes.some((node) => node.effectKind === 'MANUAL_ADJUDICATION')

const CHECKS: Record<string, (unit: Unit, nodes: readonly Node[]) => string[]> = {
  /** A fixed DC the effects author is a DC the text prints. */
  FIXED_DC: ({ text }, nodes) =>
    nodes
      .flatMap((node) => [
        isNode(node.dc) && node.dc.kind === 'FIXED' ? node.dc.value : undefined,
        node.dcMethod === 'FIXED_DC' ? node.baseDc : undefined,
        node.fixedDc,
        node.escapeDc
      ])
      .filter((dc): dc is number => typeof dc === 'number' && !text.includes(`DC ${dc}`))
      .map((dc) => `authors DC ${dc}`),

  /** A saving throw the effects author uses an ability the text names for a saving throw. */
  SAVE_ABILITY: ({ text }, nodes) =>
    nodes
      .filter((node) => 'dcMethod' in node || node.effectKind === 'FOLLOW_UP_SAVE')
      .map((node) => ABILITY_NAMES.get(String(node.abilityDefinitionId)))
      .filter(
        (ability): ability is string =>
          ability !== undefined &&
          !new RegExp(
            `\\b${ability}\\b[^.]{0,40}\\bsav(?:e|ing throw)|\\bsaving throw\\b[^.]{0,40}\\b${ability}\\b`,
            'i'
          ).test(text)
      )
      .map((ability) => `authors a ${ability} save`),

  /** A label that prints "(Recharge N-6)" holds that recharge rule, and no other record does. */
  RECHARGE: ({ label, node }) => {
    const printed = /\(Recharge (\d)(?:-6)?\)/.exec(label)?.[1]
    const rules = Array.isArray(node.ruleDefinitionIds) ? node.ruleDefinitionIds : []
    const authored = Object.keys(RECHARGE_RULES).find((roll) =>
      rules.includes(RECHARGE_RULES[roll])
    )
    return printed === authored
      ? []
      : [`prints recharge ${printed ?? 'none'}, authors ${authored ?? 'none'}`]
  },

  /** A printed repeat of the saving throw is a later follow-up save. */
  REPEAT_SAVE: ({ text }, nodes) =>
    REPEAT_SAVE.test(text) &&
    !hasRuling(nodes) &&
    !nodes.some(
      (node) =>
        node.effectKind === 'FOLLOW_UP_SAVE' &&
        (node.timing !== 'IMMEDIATE' || 'repeatTiming' in node)
    )
      ? ['prints a repeated saving throw']
      : [],

  /** "Uses an action to wake it" is an end trigger for an action used on the holder. */
  WAKE_ACTION: ({ text }, nodes) =>
    WAKE_ACTION.test(text) &&
    !hasRuling(nodes) &&
    !nodes.some(
      (node) =>
        Array.isArray(node.endTriggers) &&
        node.endTriggers.some(
          (trigger) => isNode(trigger) && trigger.event === 'ACTION_USED_ON_HOLDER'
        )
    )
      ? ['prints an action that wakes the holder']
      : [],

  /** An attack printed against "one prone creature" requires a prone target. */
  PRONE_TARGET: ({ text }, nodes) =>
    /\bone prone (?:creature|target)\b/i.test(text) &&
    !nodes.some(
      (node) =>
        Array.isArray(node.targetRequirements) &&
        node.targetRequirements.some(
          (requirement) =>
            isNode(requirement) &&
            requirement.kind === 'HAS_CONDITION' &&
            Array.isArray(requirement.conditionIds) &&
            requirement.conditionIds.includes(PRONE)
        )
    )
      ? ['prints a prone target']
      : [],

  /** "Knocked prone" is a prone condition. */
  KNOCKED_PRONE: ({ text }, nodes) =>
    /\bknocked prone\b/i.test(text) &&
    !hasRuling(nodes) &&
    !nodes.some((node) => node.effectKind === 'CONDITION' && node.conditionId === PRONE)
      ? ['prints knocked prone']
      : []
}

/**
 * The stat block prints no check to get out of a swallowing creature: the creature regurgitates on
 * a failed Constitution save after taking enough damage in one turn. The effects author an escape
 * check instead, because no option holds a damage threshold (a RULES-7 candidate). The Tarrasque's
 * Swallow is the same case and has no entry: its check has the DC its text prints for the save.
 */
const SWALLOW_ESCAPE = 'Swallowed: an escape check stands in for the printed damage threshold.'
/** The ancestry table, on the parent record, prints the saving throw of each breath weapon. */
const ANCESTRY_TABLE = "The ancestry table on the parent record prints this breath weapon's save."

/** `<check> <record key>` to the reason the authoring is right as it stands. */
const EXCEPTIONS: Record<string, string> = {
  'FIXED_DC creatures > Behir > Swallow': SWALLOW_ESCAPE,
  'FIXED_DC creatures > Giant Frog > Swallow': SWALLOW_ESCAPE,
  'FIXED_DC creatures > Giant Toad > Swallow': SWALLOW_ESCAPE,
  'FIXED_DC creatures > Kraken > Bite': SWALLOW_ESCAPE,
  'FIXED_DC creatures > Remorhaz > Swallow': SWALLOW_ESCAPE,
  'FIXED_DC creatures > Mimic > Pseudopod':
    'The Adhesive trait prints the escape DC of the grapple.',
  'FIXED_DC creatures > Shambling Mound > Slam':
    'Multiattack prints the escape DC of the grapple that two Slam hits start.',
  'SAVE_ABILITY races > Dragonborn > Draconic Ancestry > Black (Acid) > Breath Weapon':
    ANCESTRY_TABLE,
  'SAVE_ABILITY races > Dragonborn > Draconic Ancestry > Blue (Lightning) > Breath Weapon':
    ANCESTRY_TABLE,
  'SAVE_ABILITY races > Dragonborn > Draconic Ancestry > Brass (Fire) > Breath Weapon':
    ANCESTRY_TABLE,
  'SAVE_ABILITY races > Dragonborn > Draconic Ancestry > Bronze (Lightning) > Breath Weapon':
    ANCESTRY_TABLE,
  'SAVE_ABILITY races > Dragonborn > Draconic Ancestry > Copper (Acid) > Breath Weapon':
    ANCESTRY_TABLE,
  'SAVE_ABILITY races > Dragonborn > Draconic Ancestry > Gold (Fire) > Breath Weapon':
    ANCESTRY_TABLE,
  'SAVE_ABILITY races > Dragonborn > Draconic Ancestry > Red (Fire) > Breath Weapon': ANCESTRY_TABLE
}

function findingsOf(unit: Unit): Finding[] {
  const nodes = nodesOf(unit.effects)
  return Object.entries(CHECKS).flatMap(([check, run]) =>
    run(unit, nodes).map((detail) => ({ check, key: unit.key, detail }))
  )
}

const findings = units.flatMap(findingsOf)
const listed = (finding: Finding) => `${finding.check} ${finding.key}` in EXCEPTIONS

describe('SRD effects match the text their record prints (RULES-3.T1)', () => {
  it('reads the records the checks are about', () => {
    expect(units.length).toBeGreaterThan(1000)
    expect(units.map(({ key }) => key)).toEqual(
      expect.arrayContaining(['spells > Freezing Sphere', 'creatures > Wolf > Bite'])
    )
  })

  it('authors what every record prints, or names why the record is right', () => {
    expect(
      findings
        .filter((finding) => !listed(finding))
        .map(({ check, key, detail }) => `${check} ${key}: ${detail}`)
    ).toEqual([])
  })

  it.each([
    ['spells > Hold Person', 'REPEAT_SAVE', (node: Node) => node.effectKind === 'FOLLOW_UP_SAVE'],
    ['spells > Sleep', 'WAKE_ACTION', (node: Node) => node.event === 'ACTION_USED_ON_HOLDER']
  ])('finds the printed end of %s once its authoring is removed (%s)', (key, check, removed) => {
    const unit = units.find((candidate) => candidate.key === key)!
    expect(findingsOf(unit)).toEqual([])
    const without = (node: unknown): unknown =>
      Array.isArray(node)
        ? node.filter((child) => !(isNode(child) && removed(child))).map(without)
        : isNode(node)
          ? Object.fromEntries(Object.entries(node).map(([name, child]) => [name, without(child)]))
          : node
    expect(
      findingsOf({ ...unit, effects: without(unit.effects) as unknown[] }).map(
        (finding) => finding.check
      )
    ).toEqual([check])
  })

  it('lists no exception that no longer applies', () => {
    const found = new Set(findings.map(({ check, key }) => `${check} ${key}`))
    expect(Object.keys(EXCEPTIONS).filter((entry) => !found.has(entry))).toEqual([])
  })
})
