/**
 * The authored scaling row a bound level reaches: the row with the highest `level` at or below
 * `boundLevel`, the lowest `order` among rows on that level, or null when every row sits above it.
 * Every System scaling reader selects through this one rule; a reader that shows a row below every
 * level (the Sheet) chooses its own fallback.
 */
export function selectScalingRow<
  Row extends { readonly level?: unknown; readonly order?: unknown }
>(rows: readonly Row[], boundLevel: number): Row | null {
  let selected: (Row & { readonly level: number; readonly order: number }) | null = null
  for (const row of rows) {
    const { level, order } = row
    if (typeof level !== 'number' || typeof order !== 'number' || level > boundLevel) continue
    if (
      selected === null ||
      level > selected.level ||
      (level === selected.level && order < selected.order)
    )
      selected = row as Row & {
        readonly level: number
        readonly order: number
      }
  }
  return selected
}

/**
 * A modifier's dice at its holder's class levels: those of the scaling row the holder's level in the
 * scaling's class reaches, or its own when it does not scale or no row is reached.
 */
export function scaledRolledDice(
  die: {
    readonly diceConfig: string
    readonly diceScaling?: {
      readonly classId: string
      readonly levels: readonly { readonly level: number; readonly diceConfig: string }[]
    }
  },
  classLevels: Readonly<Record<string, number>>
): string {
  const scaling = die.diceScaling
  if (!scaling) return die.diceConfig
  const row = selectScalingRow(
    scaling.levels.map((level) => ({ ...level, order: 0 })),
    classLevels[scaling.classId] ?? 0
  )
  return row?.diceConfig ?? die.diceConfig
}
