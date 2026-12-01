import { NumberInput } from '@mantine/core'
import { characterProgressionCapabilityRegistry } from '@artificer-toolkit/rules-runtime/platformPolicyModules'
import type {
  CharacterBuilderPayloadDto,
  CharacterBuilderReferencesDto
} from '@artificer-toolkit/schema/api/characters'
import type { SelectOption } from '#forms/utils/formUtils'
import type { CharacterFormValues } from '../../core/characterBuilder.types'
import { getHitpointAbilityModifier } from './characterAbilities'
import { formatSignedNumber } from './abilityFormatting'
import * as sharedStyles from '../../shared/builderShared.css'
import * as styles from './characterAbilities.css'

type HitpointLevel = CharacterFormValues['intent']['hitpoints']['levels'][number]

export function CharacterHitpointProgression({
  abilityOptions,
  character,
  classReferences,
  isManual,
  onChange,
  readOnly,
  resolvedAbilityScores,
  rows
}: {
  abilityOptions: SelectOption[]
  character: CharacterFormValues
  classReferences: CharacterBuilderReferencesDto['classes']
  isManual: boolean
  onChange: (rows: HitpointLevel[]) => void
  readOnly: boolean
  resolvedAbilityScores: CharacterBuilderPayloadDto['resolution']['summary']['abilities']
  rows: HitpointLevel[]
}) {
  const totalHitpoints = rows.reduce((total, row) => total + row.value, 0)
  const progression = characterProgressionCapabilityRegistry.require(character.systemId)
  const hitpointAbility = progression.derivedStatisticAbilityCodes.hitPoints
  const abilityModifier = getHitpointAbilityModifier({ character, resolvedAbilityScores })
  const abilityLabel = abilityOptions.find((option) => option.value === hitpointAbility)?.label

  const modifierText = `${formatSignedNumber(abilityModifier)}${abilityLabel ? ` ${abilityLabel}` : ''}`
  const isMulticlass = character.intent.classes.length > 1
  const unrolledLevelCount = isManual
    ? rows.filter((row) => row.level !== 1 && row.rolls?.[0]?.value === undefined).length
    : 0

  return (
    <section className={`${sharedStyles.inlinePanel} ${styles.hitpointPanel}`}>
      <header className={styles.hitpointHeader}>
        <h3 className={sharedStyles.stepFieldGroupTitle}>Hit points</h3>
        <p className={styles.hitpointMaximum}>
          <span className={styles.hitpointMaximumLabel}>Maximum HP</span>
          <span className={styles.hitpointMaximumValue} data-testid='hitpoint-maximum'>
            {totalHitpoints}
          </span>
          {unrolledLevelCount > 0 ? (
            <span className={sharedStyles.mutedText} data-testid='hitpoint-unrolled'>
              {`${unrolledLevelCount} ${unrolledLevelCount === 1 ? 'level' : 'levels'} not rolled`}
            </span>
          ) : null}
        </p>
      </header>
      {rows.length === 0 ? (
        <p className={sharedStyles.mutedText}>Add a class to calculate hit points.</p>
      ) : (
        character.intent.classes.map((classRow) => {
          const classReference = classReferences.find((record) => record.id === classRow.classId)
          const classLabel = classReference?.label ?? classRow.classId
          const classRows = rows.filter((row) => row.classId === classRow.classId)
          const dieSides = progression.hitDieSize(classReference?.hitpoint?.dieConfig)

          return (
            <div key={`hp-class-${classRow.classId}`} className={styles.hitpointClass}>
              <div className={styles.hitpointClassHeader}>
                <span className={styles.hitpointClassName}>{classLabel}</span>
                <span className={sharedStyles.mutedText}>
                  {dieSides ? `d${dieSides} hit die` : 'Hit die unavailable'}
                </span>
                {isMulticlass ? (
                  <span className={styles.hitpointClassSubtotal}>
                    {`${classRows.reduce((total, row) => total + row.value, 0)} HP`}
                  </span>
                ) : null}
              </div>
              <ol aria-label={`${classLabel} levels`} className={styles.hitpointLevels}>
                {classRows.map((row) => {
                  const roll = row.rolls?.[0]?.value
                  const isStartingLevel = row.level === 1
                  const takesRoll = isManual && !isStartingLevel
                  const dieKind = isStartingLevel ? 'maximum' : takesRoll ? 'roll' : 'average'
                  const levelLabel = `${classLabel} ${row.classLevel}`

                  return (
                    <li
                      key={`hp-${row.classId}-${row.classLevel}`}
                      className={styles.hitpointLevel}
                    >
                      <span className={styles.hitpointLevelName}>
                        <span data-testid='hitpoint-class-level'>{levelLabel}</span>
                        <span
                          className={sharedStyles.mutedText}
                          data-testid='hitpoint-character-level'
                        >{`Character level ${row.level}`}</span>
                      </span>
                      <span className={styles.hitpointBreakdown}>
                        {!dieSides ? (
                          <span>Hit die unavailable</span>
                        ) : takesRoll && !readOnly ? (
                          <span className={styles.hitpointRoll}>
                            <NumberInput
                              hideControls
                              aria-label={`${levelLabel} d${dieSides} roll`}
                              inputMode='numeric'
                              placeholder={`1–${dieSides}`}
                              min={1}
                              max={dieSides}
                              className={styles.hitpointRollInput}
                              value={roll ?? ''}
                              onChange={(value) => {
                                if (typeof value !== 'number') return
                                const nextRoll = Math.min(dieSides, Math.max(1, Math.trunc(value)))
                                onChange(
                                  rows.map((candidate) =>
                                    candidate === row
                                      ? {
                                          ...candidate,
                                          value: progression.hitPointGain({
                                            die: dieSides,
                                            characterLevel: row.level,
                                            fixed: false,
                                            roll: nextRoll,
                                            modifier: abilityModifier
                                          }),
                                          rolls: [{ die: dieSides, value: nextRoll }]
                                        }
                                      : candidate
                                  )
                                )
                              }}
                            />
                            <span className={sharedStyles.mutedText}>{`(d${dieSides} roll)`}</span>
                          </span>
                        ) : takesRoll && roll === undefined ? (
                          <span>{`d${dieSides} not rolled`}</span>
                        ) : (
                          <span>
                            {/* The die part of the level's gain: the same rule with no modifier. */}
                            {progression.hitPointGain({
                              die: dieSides,
                              characterLevel: row.level,
                              fixed: !isManual,
                              roll: roll ?? null,
                              modifier: 0
                            })}
                            <span
                              className={sharedStyles.mutedText}
                            >{` (d${dieSides} ${dieKind})`}</span>
                          </span>
                        )}
                        <span className={sharedStyles.mutedText}>{modifierText}</span>
                      </span>
                      <span className={styles.hitpointGain} data-testid='hitpoint-gain'>
                        {`${row.value} HP`}
                      </span>
                    </li>
                  )
                })}
              </ol>
            </div>
          )
        })
      )}
    </section>
  )
}
