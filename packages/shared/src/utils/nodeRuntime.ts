import type { ConditionIfExpr, IdRef, NodeLocalCollectionSource } from './nodeDefinition.js'

export type RuntimePath = readonly (string | number)[]

export type NodeRuntimeScope = {
  systemId?: string
  values: Record<string, unknown>
  parentValues?: Record<string, unknown>
  ancestors?: readonly Record<string, unknown>[]
}

export function isRuntimeRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function getValueAtPath(source: unknown, path: RuntimePath): unknown {
  return path.reduce<unknown>((current, segment) => {
    if (current == null) return undefined

    if (typeof segment === 'number') {
      return Array.isArray(current) ? current[segment] : undefined
    }

    return isRuntimeRecord(current) ? current[segment] : undefined
  }, source)
}

export function resolveLocalCollectionOptions(
  source: NodeLocalCollectionSource,
  scope: NodeRuntimeScope
): Array<{ value: string; label: string }> {
  const root =
    source.up === undefined
      ? (scope.ancestors?.at(-1) ?? scope.values)
      : scope.ancestors?.[source.up - 1]
  const collection =
    getValueAtPath(root, source.rootCollectionPath) ??
    (source.fallbackCollectionPath && getValueAtPath(root, source.fallbackCollectionPath))
  if (!Array.isArray(collection)) return []
  const self = source.omitSelf ? getValueAtPath(scope.values, source.valuePath) : undefined

  const options: Array<{ value: string; label: string }> = []
  for (const item of collection) {
    if (!isRuntimeRecord(item)) return []
    if (source.where && getValueAtPath(item, source.where.path) !== source.where.equals) continue

    const value = getValueAtPath(item, source.valuePath)
    const label = getValueAtPath(item, source.labelPath) ?? source.unnamedLabel
    if (typeof value !== 'string' || typeof label !== 'string') {
      if (source.labelSource) continue
      return []
    }
    if (value !== self) options.push({ value, label })
  }

  return options
}

/**
 * Every object under `root` that holds an object at `key` with a string `id`, as that object's id and
 * its owner's label. An id that more than one object carries appears once per carrier.
 */
export function collectDocumentObjects(
  root: unknown,
  key: string
): Array<{ id: string; label: string }> {
  const found: Array<{ id: string; label: string }> = []
  const visit = (node: unknown, holder: string) => {
    if (Array.isArray(node)) return node.forEach((child) => visit(child, holder))
    if (!isRuntimeRecord(node)) return
    // An object is named by the nearest labelled record holding it, never by its id.
    const label = typeof node.label === 'string' && node.label ? node.label : holder
    for (const object of [node[key]].flat())
      if (isRuntimeRecord(object) && typeof object.id === 'string')
        found.push({ id: object.id, label })
    Object.values(node).forEach((child) => visit(child, label))
  }
  visit(root, 'Unnamed')
  return found
}

/** The objects `collectDocumentObjects` finds, minus the ids more than one object carries. */
export function unambiguousDocumentObjects(
  objects: readonly { id: string; label: string }[]
): Array<{ value: string; label: string }> {
  const counts = new Map<string, number>()
  for (const { id } of objects) counts.set(id, (counts.get(id) ?? 0) + 1)
  return numberRepeatedLabels(
    objects.filter(({ id }) => counts.get(id) === 1).map(({ id, label }) => ({ value: id, label }))
  )
}

/** Tells apart the options that share a name: "Rage (1)", "Rage (2)". */
export function numberRepeatedLabels<T extends { label: string }>(options: readonly T[]): T[] {
  const totals = new Map<string, number>()
  for (const { label } of options) totals.set(label, (totals.get(label) ?? 0) + 1)
  const seen = new Map<string, number>()
  return options.map((option) => {
    if (totals.get(option.label) === 1) return option
    const nth = (seen.get(option.label) ?? 0) + 1
    seen.set(option.label, nth)
    return { ...option, label: `${option.label} (${nth})` }
  })
}

export function resolveIdRef(ref: IdRef, scope: NodeRuntimeScope): unknown {
  return getValueAtPath(resolveScopedSource(ref, scope), ref.path)
}

export function isIdRef(value: unknown): value is IdRef {
  if (!isRuntimeRecord(value)) return false
  if (value.from === 'LOCAL' || value.from === 'PARENT') {
    return Array.isArray(value.path)
  }

  return value.from === 'ANCESTOR' && typeof value.up === 'number' && Array.isArray(value.path)
}

export function evaluateConditionIf(
  expr: ConditionIfExpr | undefined,
  scope: NodeRuntimeScope
): boolean {
  if (!expr) return true

  switch (expr.kind) {
    case 'AND':
      return expr.expressions.every((child) => evaluateConditionIf(child, scope))
    case 'OR':
      return expr.expressions.some((child) => evaluateConditionIf(child, scope))
    case 'NOT':
      return !evaluateConditionIf(expr.expression, scope)
    case 'PREDICATE': {
      const left = getValueAtPath(resolveScopedSource(expr, scope), expr.path)

      switch (expr.op) {
        case '=':
          return left === expr.value
        case '>':
          return compareNumbers(
            left,
            expr.value,
            (leftNumber, rightNumber) => leftNumber > rightNumber
          )
        case '>=':
          return compareNumbers(
            left,
            expr.value,
            (leftNumber, rightNumber) => leftNumber >= rightNumber
          )
        case '<':
          return compareNumbers(
            left,
            expr.value,
            (leftNumber, rightNumber) => leftNumber < rightNumber
          )
        case '<=':
          return compareNumbers(
            left,
            expr.value,
            (leftNumber, rightNumber) => leftNumber <= rightNumber
          )
        case 'contains':
          return containsAny(left, expr.value)
        case 'empty':
          return isEmptyValue(left)
        case 'onlyValues':
          return hasOnlyValues(left, expr.value)
        default:
          throw new Error(`Unknown condition predicate: ${JSON.stringify(expr)}`)
      }
    }
    default: {
      const impossibleExpression: never = expr
      throw new Error(`Unknown condition expression kind: ${JSON.stringify(impossibleExpression)}`)
    }
  }
}

export function clearValuesAtPaths<TValues extends Record<string, unknown>>(
  values: TValues,
  paths: readonly RuntimePath[]
): { values: TValues; clearedPaths: RuntimePath[] } {
  let nextValues: unknown = values
  const clearedPaths: RuntimePath[] = []

  for (const path of paths) {
    const result = clearValueAtPath(nextValues, path)
    nextValues = result.value
    if (result.cleared) clearedPaths.push(path)
  }

  return {
    values: isRuntimeRecord(nextValues) ? (nextValues as TValues) : values,
    clearedPaths
  }
}

function resolveScopedSource(
  ref: { from: 'LOCAL' | 'PARENT' | 'ANCESTOR'; up?: number },
  scope: NodeRuntimeScope
): unknown {
  if (ref.from === 'LOCAL') return scope.values
  if (ref.from === 'PARENT') return scope.parentValues

  const index = Math.max((ref.up ?? 1) - 1, 0)
  return scope.ancestors?.[index]
}

function compareNumbers(
  left: unknown,
  right: unknown,
  compare: (leftNumber: number, rightNumber: number) => boolean
): boolean {
  return typeof left === 'number' && typeof right === 'number' && compare(left, right)
}

function containsAny(left: unknown, rightValues: readonly unknown[]): boolean {
  if (Array.isArray(left)) {
    return rightValues.some((value) => left.includes(value))
  }

  if (typeof left === 'string') {
    return rightValues.some((value) => typeof value === 'string' && left.includes(value))
  }

  return false
}

function isEmptyValue(value: unknown): boolean {
  return (
    value === undefined ||
    value === null ||
    value === '' ||
    (Array.isArray(value) && value.length === 0)
  )
}

function hasOnlyValues(left: unknown, rightValues: readonly unknown[]): boolean {
  if (!Array.isArray(left)) return false
  return left.every((value) => rightValues.includes(value))
}

function clearValueAtPath(value: unknown, path: RuntimePath): { value: unknown; cleared: boolean } {
  if (path.length === 0) return { value, cleared: false }

  const [head, ...tail] = path
  if (typeof head === 'number') {
    if (!Array.isArray(value) || head < 0 || head >= value.length) return { value, cleared: false }

    const nextArray = [...value]
    if (tail.length === 0) {
      nextArray.splice(head, 1)
      return { value: nextArray, cleared: true }
    }

    const child = clearValueAtPath(nextArray[head], tail)
    if (!child.cleared) return { value, cleared: false }

    nextArray[head] = child.value
    return { value: nextArray, cleared: true }
  }

  if (!isRuntimeRecord(value) || !(head in value)) return { value, cleared: false }

  const nextRecord = { ...value }
  if (tail.length === 0) {
    delete nextRecord[head]
    return { value: nextRecord, cleared: true }
  }

  const child = clearValueAtPath(nextRecord[head], tail)
  if (!child.cleared) return { value, cleared: false }

  nextRecord[head] = child.value
  return { value: nextRecord, cleared: true }
}

export function setValueAtPath(
  source: Record<string, unknown>,
  path: RuntimePath,
  value: unknown
): Record<string, unknown> {
  const nextValue = setValueAtPathSegment(source, path, value)
  return isRuntimeRecord(nextValue) ? nextValue : source
}

function setValueAtPathSegment(source: unknown, path: RuntimePath, value: unknown): unknown {
  if (path.length === 0) return value

  const [head, ...tail] = path

  if (typeof head === 'number') {
    const nextArray = Array.isArray(source) ? [...source] : []
    nextArray[head] = setValueAtPathSegment(nextArray[head], tail, value)
    return nextArray
  }

  const nextRecord = isRuntimeRecord(source) ? { ...source } : {}
  nextRecord[head] = setValueAtPathSegment(nextRecord[head], tail, value)
  return nextRecord
}
