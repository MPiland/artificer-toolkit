import { getAuthoringFieldValue, toAuthoringFieldName } from '../utils/pathUtils'
import { hasContent, type CanvasField, type CanvasSlot } from './authoringCanvasModel'

type Applies = NonNullable<NonNullable<CanvasSlot['group']['authoring']['part']>['applies']>

/** A setting the node shows without being asked: one that is set, or still has to be. */
export function isShownSetting(field: CanvasField) {
  return field.hasContent ? !field.isQuiet : field.node.required
}

/** Which of a record's effects, by index, a setting governs. */
export function governedEffects({
  applies,
  kinds,
  recordName,
  setting,
  values
}: {
  applies: Applies
  /** The kind of each effect in the record. */
  kinds: readonly unknown[]
  recordName: string
  setting: CanvasField
  values: Record<string, unknown>
}): number[] {
  const every = kinds.map((_, index) => index)
  if (!applies.lasting) return every
  const { repeatsWith, settings, values: lastingKinds } = applies.lasting
  const settingPath = setting.fieldName.slice(recordName.length + 1)
  if (!settings.includes(settingPath)) return every
  const repeats = getAuthoringFieldValue(values, `${recordName}.${repeatsWith}`)
  if (hasContent(repeats)) return every
  const lasting = every.filter((index) => lastingKinds.includes(String(kinds[index])))
  return lasting.length ? lasting : every
}

/** The kind of each effect a record applies. */
export function effectKinds(applies: Applies, recordName: string, values: Record<string, unknown>) {
  const list = getAuthoringFieldValue(values, toAuthoringFieldName(recordName, [applies.list]))
  const select = applies.lasting?.select
  return Array.isArray(list)
    ? list.map((_, index) =>
        select
          ? getAuthoringFieldValue(values, `${recordName}.${applies.list}[${index}].${select}`)
          : undefined
      )
    : []
}

/** Whether a new effect of this kind can join a record without its settings changing the effect. */
export function acceptsEffect({
  applies,
  kind,
  recordName,
  settings,
  values
}: {
  applies: Applies
  kind: string | undefined
  recordName: string
  settings: readonly CanvasField[]
  values: Record<string, unknown>
}) {
  const kinds = [...effectKinds(applies, recordName, values), kind]
  return settings
    .filter((setting) => !setting.isQuiet && setting.hasContent)
    .every(
      (setting) =>
        !governedEffects({ applies, kinds, recordName, setting, values }).includes(kinds.length - 1)
    )
}
