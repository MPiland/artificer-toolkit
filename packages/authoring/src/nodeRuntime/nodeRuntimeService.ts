import type { NodeRuntimeSourceReader } from './nodeRuntimeSourceContract.js'
import {
  nodeRuntimeNormalizeValuesRequestDtoSchema,
  nodeRuntimeResolveRequestDtoSchema,
  type NodeRuntimeNormalizeValuesRequestDto,
  type NodeRuntimeNormalizeValuesResponseDto,
  type NodeRuntimeNodeDto,
  type NodeRuntimeOptionDto,
  type NodeRuntimeResolvedScopeDto,
  type NodeRuntimeResolveRequestDto,
  type NodeRuntimeResolveResponseDto,
  type NodeRuntimeSectionDto,
  type NodeRuntimeStepDto
} from '@artificer-toolkit/schema/api/nodeRuntime'
import type {
  ArrayGroupPresentation,
  InlineFilter,
  NodeArrayAuthoringMeta,
  NodeDocumentObjectsSource,
  NodeLocalCollectionSource,
  RuntimeNodeEntry,
  RuntimeNodeMap,
  NodeSelectSource,
  RelationshipPlan
} from '@artificer-toolkit/shared/maps'
import {
  clearValuesAtPaths,
  collectDocumentObjects,
  evaluateConditionIf,
  getValueAtPath,
  isIdRef,
  resolveIdRef,
  resolveLocalCollectionOptions,
  isRuntimeRecord,
  numberRepeatedLabels,
  isDrawnApart,
  resolveArrayAuthoringMeta,
  resolveInputAuthoringMeta,
  resolveNodeMapSteps,
  resolveObjectAuthoringMeta,
  setValueAtPath,
  unambiguousDocumentObjects,
  type NodeRuntimeScope,
  type RuntimePath,
  type SectionedNodeGroup,
  type SteppedNodeGroup
} from '@artificer-toolkit/shared/utils'
import { diceConfigurationError } from '@artificer-toolkit/shared/rolls'
import {
  executeRelationshipPlan,
  restrictPlanToOptionValues,
  streamToOptions
} from './relationshipExecutor.js'
import { readBlankMeanings } from './blankMeanings.js'
import { getRuntimeNodeMap } from './mapRegistry.js'
import { systemCoreCodeTables } from './systemSourceRows.js'

type NodeRuntimeReader = NodeRuntimeSourceReader

type NormalizedValues = {
  values: Record<string, unknown>
  clearedPaths: RuntimePath[]
  refusedPaths: RuntimePath[]
}

/**
 * A value an editor keeps for the author and ingress refuses: dice text the rules engine cannot
 * roll, or a choice left blank where the System leaves several options.
 */
type IngressError = { path: RuntimePath; message: string; blankChoice?: true }

/** Ingress refuses a document because the author has not chosen at `path`. */
export class BlankChoiceError extends Error {
  readonly path: RuntimePath

  constructor({ path, message }: Pick<IngressError, 'path' | 'message'>) {
    super(message)
    this.path = path
  }
}

type NormalizedDocument = NormalizedValues & { ingressErrors: IngressError[] }

const coreCodeTables = new Set<string>(systemCoreCodeTables)

export async function resolveNodeRuntime(
  db: NodeRuntimeReader,
  request: NodeRuntimeResolveRequestDto
): Promise<NodeRuntimeResolveResponseDto> {
  const parsedRequest = nodeRuntimeResolveRequestDtoSchema.parse(request)
  const resolveScope = createScopeResolver(db)
  const resolved = await resolveScope(parsedRequest)
  const scopes = await resolveNestedScopes(resolveScope, parsedRequest, resolved.steps, [])

  return {
    ...resolved,
    scopes
  }
}

type ScopeResolver = (request: NodeRuntimeResolveRequestDto) => Promise<ResolvedRuntimeScope>

/**
 * Resolves each distinct scope of one request once. A scope's model depends only on its map and
 * the scope values the map's definitions read, which are all IdRef-shaped refs (conditions,
 * relationship inputs and where values) or local collections. Scopes that agree on those values
 * share one resolved model, so a Class with hundreds of grant rows resolves each grant model once.
 */
function createScopeResolver(db: NodeRuntimeReader): ScopeResolver {
  const resolved = new Map<string, Promise<ResolvedRuntimeScope>>()
  // Every scope under one root asks for the same objects, so a root is walked once for each key.
  const collected = new Map<unknown, Map<string, ReturnType<typeof collectDocumentObjects>>>()
  const collect: typeof collectDocumentObjects = (root, key) => {
    const byKey =
      collected.get(root) ?? new Map<string, ReturnType<typeof collectDocumentObjects>>()
    collected.set(root, byKey)
    const objects = byKey.get(key) ?? collectDocumentObjects(root, key)
    byKey.set(key, objects)
    return objects
  }
  return (request) => {
    const scope = toScope(request)
    const reads = scopeReads(getRuntimeNodeMap(request.mapId)).map((read) => {
      const value = read(scope, collect)
      // Wrapped so an unset value stays distinct from an explicit null.
      return value === undefined ? 0 : [value]
    })
    const key = JSON.stringify([request.mapId, request.systemId, reads])
    let pending = resolved.get(key)
    if (!pending) {
      pending = resolveNodeRuntimeScope(db, request, 'EDITOR')
      resolved.set(key, pending)
    }
    return pending
  }
}

/** One value a scope's model depends on; collect finds a document's objects for it. */
type ScopeRead = (scope: NodeRuntimeScope, collect: typeof collectDocumentObjects) => unknown

const scopeReadsByMap = new WeakMap<RuntimeNodeMap, ScopeRead[]>()

function scopeReads(nodeMap: RuntimeNodeMap): ScopeRead[] {
  let reads = scopeReadsByMap.get(nodeMap)
  if (!reads) {
    reads = []
    collectScopeReads(nodeMap, reads, new Set())
    scopeReadsByMap.set(nodeMap, reads)
  }
  return reads
}

/** Walks a map's definitions for every scope read; a group's child map is its own scope. */
function collectScopeReads(definition: unknown, reads: ScopeRead[], seen: Set<object>): void {
  if (typeof definition !== 'object' || definition === null || seen.has(definition)) return
  seen.add(definition)
  if (isIdRef(definition)) reads.push((scope) => resolveIdRef(definition, scope))
  if (isRuntimeRecord(definition) && definition.kind === 'LOCAL_COLLECTION')
    reads.push((scope) =>
      resolveLocalCollectionOptions(definition as NodeLocalCollectionSource, scope)
    )
  if (isRuntimeRecord(definition) && definition.kind === 'DOCUMENT_OBJECTS')
    reads.push((scope, collect) =>
      readDocumentObjects(definition as NodeDocumentObjectsSource, scope, collect)
    )
  for (const [key, child] of Object.entries(definition)) {
    if (key === 'nodes' && isRuntimeRecord(definition) && definition.kind === 'GROUP') continue
    collectScopeReads(child, reads, seen)
  }
}

/**
 * `EDITOR` resolves every option an editor offers; `CHECK` resolves only the options that could
 * match a select's current value, which is all ingress normalization compares.
 */
type OptionResolution = 'EDITOR' | 'CHECK'

async function resolveNodeRuntimeScope(
  db: NodeRuntimeReader,
  request: NodeRuntimeResolveRequestDto,
  optionResolution: OptionResolution
): Promise<ResolvedRuntimeScope> {
  const stated = toScope(request)
  const nodeMap = await expandKeyedNodes(db, getRuntimeNodeMap(request.mapId), stated)
  const scope = { ...stated, values: readBlankMeanings(nodeMap, stated) }
  const steps = resolveRuntimeSteps(nodeMap)
  const resolvedSteps: NodeRuntimeStepDto[] = []
  const clearPaths: RuntimePath[] = []

  for (const step of steps) {
    const resolvedSections: NodeRuntimeSectionDto[] = []

    for (const section of step.sections) {
      const nodes = await resolveSectionNodes(db, section, scope, clearPaths, optionResolution)
      resolvedSections.push({
        id: section.id,
        label: section.label,
        ...(section.description === undefined ? {} : { description: section.description }),
        order: section.order,
        nodes
      })
    }

    resolvedSteps.push({
      id: step.id,
      label: step.label,
      description: step.description,
      order: step.order,
      sections: resolvedSections
    })
  }

  const effectiveClearPaths = removePathsOwnedByVisibleNodes(clearPaths, resolvedSteps)

  return {
    mapId: nodeMap.mapId,
    steps: reconcileNodeClearPaths(resolvedSteps, effectiveClearPaths),
    clearPaths: effectiveClearPaths
  }
}

/** A map keyed by a System table gets one node per row of the request's System, in row order. */
async function expandKeyedNodes(
  db: NodeRuntimeReader,
  nodeMap: RuntimeNodeMap,
  scope: NodeRuntimeScope
): Promise<RuntimeNodeMap> {
  if (!nodeMap.keyedBy) return nodeMap
  const { rows, entry } = nodeMap.keyedBy
  const options = streamToOptions(await executeRelationshipPlan(db, rows, scope))
  return {
    ...nodeMap,
    nodes: Object.fromEntries(
      options.map(({ value, label, short }, index): [string, RuntimeNodeEntry] => [
        value,
        {
          ...entry,
          path: [value],
          label,
          order: (index + 1) * 10,
          ...(short && entry.kind === 'INPUT' ? { authoring: { short } } : {})
        }
      ])
    )
  }
}

/** The scopes of every held nested group under `steps`, as `resolveNodeRuntime` returns them. */
export async function resolveNestedRuntimeScopes(
  db: NodeRuntimeReader,
  request: NodeRuntimeResolveRequestDto,
  steps: readonly NodeRuntimeStepDto[]
): Promise<NodeRuntimeResolvedScopeDto[]> {
  return resolveNestedScopes(createScopeResolver(db), request, steps, [])
}

async function resolveNestedScopes(
  resolveScope: ScopeResolver,
  request: NodeRuntimeResolveRequestDto,
  steps: readonly NodeRuntimeStepDto[],
  parentPath: RuntimePath
): Promise<NodeRuntimeResolvedScopeDto[]> {
  const scopes: NodeRuntimeResolvedScopeDto[] = []

  for (const step of steps) {
    for (const section of step.sections) {
      for (const node of section.nodes) {
        if (!node.visible || node.kind !== 'GROUP' || !node.childMapId) continue

        const groupValue = getValueAtPath(request.values, node.path)
        const childAncestors = [request.values, ...(request.ancestors ?? [])]

        if (node.groupKind === 'OBJECT') {
          // A blank object still needs its fields.
          if (!isRuntimeRecord(groupValue)) continue

          const childPath = [...parentPath, ...node.path]
          const childRequest = {
            mapId: node.childMapId,
            values: groupValue,
            parentValues: request.values,
            ancestors: childAncestors,
            systemId: request.systemId
          }
          const child = await resolveScope(childRequest)

          scopes.push({
            mapId: child.mapId,
            path: childPath,
            steps: child.steps,
            clearPaths: child.clearPaths
          })
          scopes.push(
            ...(await resolveNestedScopes(resolveScope, childRequest, child.steps, childPath))
          )
          continue
        }

        if (!Array.isArray(groupValue)) continue

        for (const [index, row] of groupValue.entries()) {
          if (!isRuntimeRecord(row)) continue

          const childPath = [...parentPath, ...node.path, index]
          const childRequest = {
            mapId: node.childMapId,
            values: row,
            parentValues: request.values,
            ancestors: childAncestors,
            systemId: request.systemId
          }
          const child = await resolveScope(childRequest)

          scopes.push({
            mapId: child.mapId,
            path: childPath,
            steps: child.steps,
            clearPaths: child.clearPaths
          })
          scopes.push(
            ...(await resolveNestedScopes(resolveScope, childRequest, child.steps, childPath))
          )
        }
      }
    }
  }

  return scopes
}

function reconcileNodeClearPaths(
  steps: readonly NodeRuntimeStepDto[],
  clearPaths: readonly RuntimePath[]
): NodeRuntimeStepDto[] {
  const effectivePaths = new Set(clearPaths.map((path) => JSON.stringify(path)))

  return steps.map((step) => ({
    ...step,
    sections: step.sections.map((section) => ({
      ...section,
      nodes: section.nodes.map((node) => ({
        ...node,
        clearPaths: node.clearPaths.filter((path) => effectivePaths.has(JSON.stringify(path)))
      }))
    }))
  }))
}

function removePathsOwnedByVisibleNodes(
  clearPaths: readonly RuntimePath[],
  steps: readonly NodeRuntimeStepDto[]
): RuntimePath[] {
  const visiblePaths = new Set<string>()

  for (const step of steps) {
    for (const section of step.sections) {
      for (const node of section.nodes) {
        if (node.visible) visiblePaths.add(JSON.stringify(node.path))
      }
    }
  }

  const retained = new Map<string, RuntimePath>()
  for (const path of clearPaths) {
    const key = JSON.stringify(path)
    if (!visiblePaths.has(key)) retained.set(key, path)
  }

  return [...retained.values()]
}

export async function normalizeNodeRuntimeValues(
  db: NodeRuntimeReader,
  request: NodeRuntimeNormalizeValuesRequestDto
): Promise<NodeRuntimeNormalizeValuesResponseDto> {
  const { previousValues, ...current } = nodeRuntimeNormalizeValuesRequestDtoSchema.parse(request)
  if (previousValues) return normalizeEdit(db, current, { ...current, values: previousValues })

  const { values, clearedPaths, refusedPaths } = await normalizeParsedValues(db, current, 'EDITOR')
  return { values, clearedPaths, refusedPaths }
}

/**
 * Clears only what the edit made inapplicable: a value the record already held out of place before
 * the edit is left as it was, for publication to judge. The labels name what goes, so an editor can
 * ask before it does.
 */
async function normalizeEdit(
  db: NodeRuntimeReader,
  request: NodeRuntimeResolveRequestDto,
  previous: NodeRuntimeResolveRequestDto
): Promise<NodeRuntimeNormalizeValuesResponseDto> {
  const before = await normalizeParsedValues(db, previous, 'EDITOR')
  const after = await normalizeParsedValues(db, request, 'EDITOR', previous)
  const valueAt = (values: unknown, path: RuntimePath) =>
    JSON.stringify(getValueAtPath(values, path))
  const stale = new Set(before.clearedPaths.map((path) => JSON.stringify(path)))
  // A hidden empty list holds nothing worth keeping, and a strict publish schema refuses it.
  const isEmptyList = (path: RuntimePath) => {
    const held = getValueAtPath(request.values, path)
    return Array.isArray(held) && held.length === 0
  }
  const isNew = (path: RuntimePath) =>
    !stale.has(JSON.stringify(path)) ||
    valueAt(before.values, path) !== valueAt(after.values, path) ||
    isEmptyList(path)
  const clearedPaths = after.clearedPaths.filter(isNew)

  const values = clearedPaths.reduce<Record<string, unknown>>(
    (result, path) => {
      const kept = getValueAtPath(after.values, path)
      return kept === undefined
        ? clearValuesAtPaths(result, [path]).values
        : setValueAtPath(result, path, kept)
    },
    isRuntimeRecord(request.values) ? request.values : {}
  )

  return {
    values,
    clearedPaths,
    refusedPaths: after.refusedPaths.filter(isNew),
    clearedLabels: clearedPaths.length
      ? await nameHeldPaths(db, previous, request.values, clearedPaths)
      : []
  }
}

/** What the fields holding a value at these paths were called where the author last saw them. */
async function nameHeldPaths(
  db: NodeRuntimeReader,
  seen: NodeRuntimeResolveRequestDto,
  values: unknown,
  paths: readonly RuntimePath[]
): Promise<string[]> {
  const model = await resolveNodeRuntime(db, seen)
  const nodes = [{ path: [] as RuntimePath, steps: model.steps }, ...model.scopes].flatMap(
    (scope) =>
      scope.steps.flatMap((step) =>
        step.sections.flatMap((section) =>
          section.nodes.map((node) => ({ ...node, path: [...scope.path, ...node.path] }))
        )
      )
  )
  const labels = paths
    .filter((path) => holdsValue(getValueAtPath(values, path)))
    .map((path) => {
      const key = JSON.stringify(path)
      const at = nodes.filter((node) => JSON.stringify(node.path) === key)
      return (at.find((node) => node.visible) ?? at[0])?.label ?? String(path.at(-1))
    })
  return [...new Set(labels)]
}

function holdsValue(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0
  if (isRuntimeRecord(value)) return Object.values(value).some(holdsValue)
  return value !== undefined && value !== null && value !== ''
}

/**
 * Normalizes an authored document at ingress (publication, import staging): it refuses a value that
 * names a System core code the System does not list, where an editor's normalization clears it,
 * and every `IngressError`.
 * It reads only the options a document's values can be, so the result equals the editor's.
 */
export async function normalizeIngressValues(
  db: NodeRuntimeReader,
  request: NodeRuntimeNormalizeValuesRequestDto
): Promise<NodeRuntimeNormalizeValuesResponseDto> {
  const { ingressErrors, ...normalized } = await normalizeParsedValues(
    db,
    nodeRuntimeNormalizeValuesRequestDtoSchema.parse(request),
    'CHECK'
  )
  const [refused] = normalized.refusedPaths
  if (refused) {
    const value = isRuntimeRecord(request.values) ? getValueAtPath(request.values, refused) : null
    throw new Error(
      `The Game System does not define ${JSON.stringify(value)} at ${refused.join('.')}.`
    )
  }
  const [ingressError] = ingressErrors
  if (ingressError?.blankChoice) throw new BlankChoiceError(ingressError)
  if (ingressError) throw new Error(`${ingressError.message} (at ${ingressError.path.join('.')})`)
  return normalized
}

// Group rows recurse here: the root request already passed the size and depth limits, and parsing
// each child again would re-walk and re-serialize the whole record, its parent and its ancestors.
async function normalizeParsedValues(
  db: NodeRuntimeReader,
  parsedRequest: NodeRuntimeResolveRequestDto,
  optionResolution: OptionResolution,
  previous?: NodeRuntimeResolveRequestDto
): Promise<NormalizedDocument> {
  const resolved = await resolveNodeRuntimeScope(db, parsedRequest, optionResolution)
  const previousSteps =
    previous && (await resolveNodeRuntimeScope(db, previous, optionResolution)).steps
  const keyedNormalized = normalizeKeyedEntries(
    parsedRequest.mapId,
    isRuntimeRecord(parsedRequest.values) ? parsedRequest.values : {},
    resolved.steps
  )
  const optionNormalized = normalizeVisibleSelectOptions(keyedNormalized.values, resolved.steps)
  const hiddenNormalized = clearValuesAtPaths(optionNormalized.values, [
    ...resolved.clearPaths,
    ...(previousSteps
      ? [
          ...pathsWithNewEntryMap(previousSteps, resolved.steps, optionNormalized.values),
          ...pathsWithNewDefaults(previousSteps, resolved.steps)
        ]
      : [])
  ])
  const nestedNormalized = await normalizeVisibleGroups(
    db,
    hiddenNormalized.values,
    resolved.steps,
    parsedRequest,
    optionResolution,
    previous
  )

  return {
    values: nestedNormalized.values,
    clearedPaths: [
      ...keyedNormalized.clearedPaths,
      ...optionNormalized.clearedPaths,
      ...hiddenNormalized.clearedPaths,
      ...nestedNormalized.clearedPaths
    ],
    refusedPaths: [
      ...keyedNormalized.refusedPaths,
      ...optionNormalized.refusedPaths,
      ...nestedNormalized.refusedPaths
    ],
    ingressErrors: [
      ...findIngressErrors(hiddenNormalized.values, resolved.steps),
      ...nestedNormalized.ingressErrors
    ]
  }
}

/**
 * The populated paths whose visible group reads its entries through a different map than the group
 * that showed there before the edit: entries written for one map do not fit another. A path with no
 * visible group on either side is left to the hidden-node rule.
 */
function pathsWithNewEntryMap(
  previousSteps: readonly NodeRuntimeStepDto[],
  steps: readonly NodeRuntimeStepDto[],
  values: Record<string, unknown>
): RuntimePath[] {
  const visibleGroups = (resolved: readonly NodeRuntimeStepDto[]) =>
    resolved.flatMap((step) =>
      step.sections.flatMap((section) =>
        section.nodes.flatMap((node) => (node.visible && node.kind === 'GROUP' ? [node] : []))
      )
    )
  const previousMaps = new Map(
    visibleGroups(previousSteps).map((node) => [JSON.stringify(node.path), node.childMapId])
  )
  return visibleGroups(steps)
    .filter((node) => {
      const previousMap = previousMaps.get(JSON.stringify(node.path))
      const value = getValueAtPath(values, node.path)
      return (
        previousMap !== undefined &&
        previousMap !== node.childMapId &&
        (Array.isArray(value) ? value.length > 0 : isPopulatedRuntimeRecord(value))
      )
    })
    .map((node) => node.path)
}

/** The paths whose System values the edit changed: a value given in place of the former ones goes. */
function pathsWithNewDefaults(
  previousSteps: readonly NodeRuntimeStepDto[],
  steps: readonly NodeRuntimeStepDto[]
): RuntimePath[] {
  const defaults = (resolved: readonly NodeRuntimeStepDto[]) =>
    resolved.flatMap((step) =>
      step.sections.flatMap((section) =>
        section.nodes.flatMap((node) =>
          node.visible && 'overridableDefault' in node && node.overridableDefault
            ? [{ path: node.path, values: JSON.stringify(node.options.map(({ value }) => value)) }]
            : []
        )
      )
    )
  const previous = new Map(
    defaults(previousSteps).map(({ path, values }) => [JSON.stringify(path), values])
  )
  return defaults(steps)
    .filter(({ path, values }) => (previous.get(JSON.stringify(path)) ?? values) !== values)
    .map(({ path }) => path)
}

function isPopulatedRuntimeRecord(value: unknown): value is Record<string, unknown> {
  return isRuntimeRecord(value) && Object.keys(value).length > 0
}

function findIngressErrors(
  values: Record<string, unknown>,
  steps: readonly NodeRuntimeStepDto[]
): IngressError[] {
  return steps.flatMap((step) =>
    step.sections.flatMap((section) =>
      section.nodes.flatMap((node) => {
        if (!node.visible || node.kind !== 'INPUT') return []
        const value = getValueAtPath(values, node.path)
        // No schema knows how many options the System leaves.
        if ('overridableDefault' in node && node.overridableDefault && node.options.length > 1)
          return value == null
            ? [{ path: node.path, message: `Choose ${node.label}.`, blankChoice: true as const }]
            : []
        if (node.constraints?.format !== 'DICE') return []
        // A blank value is the publish schema's business.
        const message =
          typeof value === 'string' && value.trim()
            ? diceConfigurationError(value, node.constraints.dice)
            : undefined
        return message ? [{ path: node.path, message }] : []
      })
    )
  )
}

// A keyed map's keys are its table's rows: a key the System does not list is cleared, and refused
// when the table holds System core codes.
function normalizeKeyedEntries(
  mapId: string,
  values: Record<string, unknown>,
  steps: readonly NodeRuntimeStepDto[]
): NormalizedValues {
  const keyedBy = getRuntimeNodeMap(mapId).keyedBy
  if (!keyedBy) return { values, clearedPaths: [], refusedPaths: [] }
  const keys = new Set(
    steps.flatMap((step) => step.sections.flatMap((section) => section.nodes.map(({ id }) => id)))
  )
  const unknownPaths = Object.keys(values)
    .filter((key) => !keys.has(key))
    .map((key): RuntimePath => [key])
  return {
    values: Object.fromEntries(Object.entries(values).filter(([key]) => keys.has(key))),
    clearedPaths: unknownPaths,
    refusedPaths: coreCodeTables.has(keyedBy.rows.table) ? unknownPaths : []
  }
}

function normalizeVisibleSelectOptions(
  values: Record<string, unknown>,
  steps: readonly NodeRuntimeStepDto[]
): NormalizedValues {
  let nextValues = values
  const clearedPaths: RuntimePath[] = []
  const refusedPaths: RuntimePath[] = []

  for (const step of steps) {
    for (const section of step.sections) {
      for (const node of section.nodes) {
        if (!node.visible || node.kind !== 'INPUT') continue
        if (
          node.type !== 'SELECT_SINGLE' &&
          node.type !== 'SELECT_NUMBER' &&
          node.type !== 'SELECT_MULTI'
        ) {
          continue
        }
        if (node.overridableDefault && node.options.length === 1) {
          // Nothing is lost, so the path is not reported as cleared.
          if (String(getValueAtPath(nextValues, node.path)) === node.options[0]!.value)
            nextValues = clearValuesAtPaths(nextValues, [node.path]).values
          continue
        }
        if (node.unknownOptions === 'PRESERVE') continue
        const clear = (path: RuntimePath) => {
          clearedPaths.push(path)
          if (node.unknownOptions === 'REFUSE') refusedPaths.push(path)
        }

        const allowedValues = new Set((node.options ?? []).map((option) => option.value))
        const currentValue = getValueAtPath(nextValues, node.path)

        if (node.type === 'SELECT_SINGLE' || node.type === 'SELECT_NUMBER') {
          if (currentValue == null || currentValue === '' || currentValue === node.blankMeans) {
            continue
          }
          if (
            ((node.type === 'SELECT_SINGLE' && typeof currentValue === 'string') ||
              (node.type === 'SELECT_NUMBER' && typeof currentValue === 'number')) &&
            allowedValues.has(String(currentValue))
          ) {
            continue
          }

          const normalized = clearValuesAtPaths(nextValues, [node.path])
          nextValues = normalized.values
          if (normalized.clearedPaths.length > 0) clear(node.path)
          continue
        }

        if (!Array.isArray(currentValue)) continue

        const nextArrayValue = currentValue.filter((value): value is string => {
          return typeof value === 'string' && allowedValues.has(value)
        })

        if (nextArrayValue.length === currentValue.length) continue

        nextValues = setValueAtPath(nextValues, node.path, nextArrayValue)
        clear(node.path)
      }
    }
  }

  return { values: nextValues, clearedPaths, refusedPaths }
}

async function normalizeVisibleGroups(
  db: NodeRuntimeReader,
  values: Record<string, unknown>,
  steps: readonly NodeRuntimeStepDto[],
  request: NodeRuntimeResolveRequestDto,
  optionResolution: OptionResolution,
  previous: NodeRuntimeResolveRequestDto | undefined
): Promise<NormalizedDocument> {
  let nextValues = values
  const clearedPaths: RuntimePath[] = []
  const refusedPaths: RuntimePath[] = []
  const ingressErrors: IngressError[] = []

  for (const step of steps) {
    for (const section of step.sections) {
      for (const node of section.nodes) {
        if (!node.visible || node.kind !== 'GROUP' || !node.childMapId) continue

        const childMapId = node.childMapId
        const groupValue = getValueAtPath(nextValues, node.path)
        const childAncestors = [nextValues, ...(request.ancestors ?? [])]
        const previousGroupValue = previous && getValueAtPath(previous.values, node.path)
        // A row is compared with the row that held its index before the edit. That holds because an
        // edit that sends previous values changes one field and never adds, removes or moves a row.
        const previousChild = (previousValues: unknown) =>
          previous && isRuntimeRecord(previousValues)
            ? {
                mapId: childMapId,
                values: previousValues,
                parentValues: previous.values,
                ancestors: [previous.values, ...(previous.ancestors ?? [])],
                systemId: previous.systemId
              }
            : undefined

        if (node.groupKind === 'OBJECT') {
          if (!isRuntimeRecord(groupValue)) continue

          const child = await normalizeParsedValues(
            db,
            {
              mapId: childMapId,
              values: groupValue,
              parentValues: nextValues,
              ancestors: childAncestors,
              systemId: request.systemId
            },
            optionResolution,
            previousChild(previousGroupValue)
          )
          nextValues = setValueAtPath(nextValues, node.path, child.values)
          clearedPaths.push(...child.clearedPaths.map((path) => [...node.path, ...path]))
          refusedPaths.push(...child.refusedPaths.map((path) => [...node.path, ...path]))
          ingressErrors.push(
            ...child.ingressErrors.map((error) => ({
              ...error,
              path: [...node.path, ...error.path]
            }))
          )
          continue
        }

        if (!Array.isArray(groupValue)) continue

        const rowValues = nextValues
        const normalizedRows = await Promise.all(
          groupValue.map((row, index) =>
            isRuntimeRecord(row)
              ? normalizeParsedValues(
                  db,
                  {
                    mapId: childMapId,
                    values: row,
                    parentValues: rowValues,
                    ancestors: childAncestors,
                    systemId: request.systemId
                  },
                  optionResolution,
                  previousChild(Array.isArray(previousGroupValue) && previousGroupValue[index])
                )
              : { values: row, clearedPaths: [], refusedPaths: [], ingressErrors: [] }
          )
        )
        // Rows normalize concurrently; their paths join in row order so the first refusal is stable.
        for (const [index, child] of normalizedRows.entries()) {
          clearedPaths.push(...child.clearedPaths.map((path) => [...node.path, index, ...path]))
          refusedPaths.push(...child.refusedPaths.map((path) => [...node.path, index, ...path]))
          ingressErrors.push(
            ...child.ingressErrors.map((error) => ({
              ...error,
              path: [...node.path, index, ...error.path]
            }))
          )
        }

        nextValues = setValueAtPath(
          nextValues,
          node.path,
          normalizedRows.map((child) => child.values)
        )
      }
    }
  }

  return { values: nextValues, clearedPaths, refusedPaths, ingressErrors }
}

async function resolveSectionNodes(
  db: NodeRuntimeReader,
  section: SectionedNodeGroup,
  scope: NodeRuntimeScope,
  clearPaths: RuntimePath[],
  optionResolution: OptionResolution
): Promise<NodeRuntimeNodeDto[]> {
  const nodes: NodeRuntimeNodeDto[] = []

  for (const entry of section.nodes) {
    nodes.push(await resolveNode(db, entry.id, entry.node, scope, clearPaths, optionResolution))
  }

  return nodes
}

async function resolveNode(
  db: NodeRuntimeReader,
  id: string,
  node: RuntimeNodeEntry,
  scope: NodeRuntimeScope,
  clearPaths: RuntimePath[],
  optionResolution: OptionResolution
): Promise<NodeRuntimeNodeDto> {
  const visible = evaluateConditionIf(node.showIf, scope)
  const required =
    visible &&
    (node.requiredIf === true ||
      (node.requiredIf !== undefined && evaluateConditionIf(node.requiredIf, scope)))
  const nodeClearPaths = visible || node.hiddenBehavior !== 'CLEAR' ? [] : [node.path]
  clearPaths.push(...nodeClearPaths)

  const baseNode = {
    id,
    path: [...node.path],
    label: node.label,
    visible,
    required,
    description: node.description,
    hiddenBehavior: node.hiddenBehavior ?? 'KEEP',
    clearPaths: nodeClearPaths
  }

  if (node.kind === 'GROUP') {
    const childMap = typeof node.nodes === 'function' ? node.nodes() : node.nodes
    // A part already says how it is drawn.
    const apart = !childMap.authoring?.part && isDrawnApart(node) ? { apart: true as const } : {}

    if (node.groupKind === 'OBJECT') {
      return {
        ...baseNode,
        kind: 'GROUP',
        groupKind: 'OBJECT',
        presentation: node.presentation,
        childMapId: childMap.mapId,
        authoring: {
          ...resolveObjectAuthoringMeta(node.label, node.authoring, childMap.authoring),
          ...apart
        }
      }
    }

    return {
      ...baseNode,
      kind: 'GROUP',
      groupKind: 'ARRAY',
      presentation: node.presentation as ArrayGroupPresentation,
      childMapId: childMap.mapId,
      authoring: {
        ...resolveArrayAuthoringMeta(
          node.label,
          node.presentation as ArrayGroupPresentation,
          node.authoring as NodeArrayAuthoringMeta | undefined,
          childMap.authoring
        ),
        ...apart
      }
    }
  }

  if (
    node.type === 'SELECT_SINGLE' ||
    node.type === 'SELECT_NUMBER' ||
    node.type === 'SELECT_MULTI'
  ) {
    const overridableDefault = 'overridableDefault' in node && node.overridableDefault
    const unknownOptions = overridableDefault ? 'PRESERVE' : unknownOptionsPolicy(node.source)
    const blankMeans = 'blankMeans' in node ? node.blankMeans : undefined
    const checked = [getValueAtPath(scope.values, node.path)]
      .flat()
      .filter((value) => value != null && value !== '')
    const source =
      // Whether one option is left takes all of them.
      optionResolution === 'EDITOR' || overridableDefault
        ? node.source
        : unknownOptions === 'PRESERVE' || checked.length === 0
          ? undefined
          : restrictSourceToOptionValues(node.source, checked)
    const options =
      visible && source
        ? [
            ...(await resolveOptions(db, source, scope)),
            ...(await resolveUnlistedOptions(db, source, scope, checked))
          ].filter((option) => option.value !== blankMeans)
        : []
    const hasNoDefault = overridableDefault && visible && options.length === 0
    if (hasNoDefault) clearPaths.push(node.path)
    return {
      ...baseNode,
      ...(overridableDefault ? { required: options.length > 1 } : {}),
      ...(hasNoDefault ? { visible: false, clearPaths: [node.path] } : {}),
      kind: 'INPUT',
      type: node.type,
      options,
      blankMeans,
      overridableDefault: overridableDefault || undefined,
      unknownOptions,
      constraints: node.constraints,
      authoring: resolveInputAuthoringMeta(node.authoring)
    }
  }

  return {
    ...baseNode,
    kind: 'INPUT',
    type: node.type,
    constraints: node.constraints,
    authoring: resolveInputAuthoringMeta(node.authoring)
  }
}

// The current values a source that keeps them does not offer here, disabled.
async function resolveUnlistedOptions(
  db: NodeRuntimeReader,
  source: NodeSelectSource,
  scope: NodeRuntimeScope,
  values: readonly unknown[]
): Promise<NodeRuntimeOptionDto[]> {
  if (source.kind !== 'INLINE_GROUPS' || !source.keepsUnlistedValue || !values.length) return []

  const offered = new Set((await resolveOptions(db, source, scope)).map(({ value }) => value))
  return dedupeOptions(toOptions(source.optionGroups.flatMap(({ options }) => options)))
    .filter(({ value }) => !offered.has(value) && values.includes(value))
    .map((option) => ({ ...option, disabled: true }))
}

/** Whether a plan reads only System core-code tables, directly or through every branch of a condition. */
export function readsOnlyCoreCodes(plan: RelationshipPlan): boolean {
  if (plan.kind === 'TABLE') return coreCodeTables.has(plan.table)
  if (plan.kind !== 'CONDITION') return false
  return (
    plan.choices.every((choice) => readsOnlyCoreCodes(choice.plan)) &&
    (plan.fallback === undefined || readsOnlyCoreCodes(plan.fallback))
  )
}

// A data source keeps an unknown value when it says so; a System core-code source refuses it.
function unknownOptionsPolicy(source: NodeSelectSource): 'PRESERVE' | 'REFUSE' | undefined {
  if (source.kind === 'DOCUMENT_OBJECTS')
    return source.preserveUnknownOptions ? 'PRESERVE' : 'REFUSE'
  if (source.kind === 'LOCAL_COLLECTION' && source.preserveUnknownOptions) return 'PRESERVE'
  if (source.kind !== 'DATA') return undefined
  if (source.preserveUnknownOptions) return 'PRESERVE'
  return readsOnlyCoreCodes(source.relationship) ? 'REFUSE' : undefined
}

// Only the rows behind `values` can decide whether `values` are options.
function restrictSourceToOptionValues(
  source: NodeSelectSource,
  values: readonly unknown[]
): NodeSelectSource {
  const restrictFilter = (filter: InlineFilter | undefined) =>
    filter && { ...filter, by: restrictPlanToOptionValues(filter.by, values) }
  switch (source.kind) {
    case 'DATA':
      return {
        ...source,
        relationship: restrictPlanToOptionValues(source.relationship, values),
        filter: restrictFilter(source.filter)
      }
    case 'INLINE_OPTIONS':
      return { ...source, filter: restrictFilter(source.filter) }
    case 'INLINE_GROUPS':
      return {
        ...source,
        optionGroups: source.optionGroups.map((group) => ({
          ...group,
          filter: restrictFilter(group.filter)
        }))
      }
    case 'LOCAL_COLLECTION':
    case 'DOCUMENT_OBJECTS':
      return source
  }
}

async function resolveOptions(
  db: NodeRuntimeReader,
  source: NodeSelectSource,
  scope: NodeRuntimeScope
): Promise<NodeRuntimeOptionDto[]> {
  switch (source.kind) {
    case 'DATA':
      return applyInlineFilter(
        db,
        streamToOptions(await executeRelationshipPlan(db, source.relationship, scope)),
        source.filter,
        scope
      )
    case 'LOCAL_COLLECTION': {
      const rows = resolveLocalCollectionOptions(source, scope)
      if (!source.labelSource || !rows.length) return rows
      const names = new Map(
        (await resolveOptions(db, source.labelSource, scope)).map((name) => [
          name.value,
          name.label
        ])
      )
      return numberRepeatedLabels(
        rows.flatMap(({ value, label }) => {
          const name = label === source.unnamedLabel ? label : names.get(label)
          return name === undefined ? [] : [{ value, label: name }]
        })
      )
    }
    case 'DOCUMENT_OBJECTS':
      return resolveDocumentObjectOptions(db, source, scope)
    case 'INLINE_OPTIONS':
      return applyInlineFilter(db, toOptions(source.options), source.filter, scope)
    case 'INLINE_GROUPS': {
      const groups = source.optionGroups.filter((group) => evaluateConditionIf(group.showIf, scope))
      const optionSets = await Promise.all(
        groups.map(async (group) => {
          return applyInlineFilter(db, toOptions(group.options), group.filter, scope)
        })
      )

      return dedupeOptions(optionSets.flat())
    }
  }
}

/** What the options of a document-objects source depend on: the root's own objects and its parent's id. */
function readDocumentObjects(
  source: NodeDocumentObjectsSource,
  scope: NodeRuntimeScope,
  collect: typeof collectDocumentObjects
) {
  const root = scope.ancestors?.at(-1) ?? scope.values
  const parentId = source.parent ? getValueAtPath(root, source.parent.idPath) : undefined
  return {
    objects: collect(root, source.key),
    parentId: typeof parentId === 'string' ? parentId : undefined
  }
}

// The root's own objects come from the values being edited, so a new one is selectable before it is
// saved; the declared parent's come from its stored source facts. A parent the reader cannot find
// refuses the whole read rather than silently narrowing the options.
async function resolveDocumentObjectOptions(
  db: NodeRuntimeReader,
  source: NodeDocumentObjectsSource,
  scope: NodeRuntimeScope
): Promise<NodeRuntimeOptionDto[]> {
  const { objects, parentId } = readDocumentObjects(source, scope, collectDocumentObjects)
  if (!source.parent || parentId === undefined) return unambiguousDocumentObjects(objects)

  const { documentTable } = source.parent
  // The shared executor applies the predicate; a reader only supplies the table's rows.
  const rowsWhere = (
    table: string,
    column: string,
    selectColumns: readonly [string, ...string[]]
  ) =>
    executeRelationshipPlan(
      db,
      {
        kind: 'TABLE',
        table,
        selectColumns,
        where: { kind: 'PREDICATE', column, op: '=', value: parentId }
      },
      scope
    )
  const [parent] = await rowsWhere(documentTable, 'id', ['id'])
  if (!parent)
    throw new Error(
      `The ${source.key} of parent document ${parentId} could not be checked: the parent was not found.`
    )
  const inherited = await rowsWhere(source.key, 'document_id', ['id', 'label'])
  return unambiguousDocumentObjects([
    ...objects,
    ...inherited.flatMap((row) =>
      isRuntimeRecord(row) && typeof row.id === 'string' && typeof row.label === 'string'
        ? [{ id: row.id, label: row.label }]
        : []
    )
  ])
}

async function applyInlineFilter(
  db: NodeRuntimeReader,
  options: readonly NodeRuntimeOptionDto[],
  filter: InlineFilter | undefined,
  scope: NodeRuntimeScope
): Promise<NodeRuntimeOptionDto[]> {
  if (!filter) return [...options]

  const allowedValues = new Set(
    (await executeRelationshipPlan(db, filter.by, scope)).map((value) => String(value))
  )

  return options.filter((option) => {
    const isMatched = allowedValues.has(option.value)
    return filter.kind === 'ALLOW' ? isMatched : !isMatched
  })
}

function toScope(request: NodeRuntimeResolveRequestDto): NodeRuntimeScope {
  return {
    systemId: request.systemId,
    values: request.values,
    parentValues: request.parentValues,
    ancestors: request.ancestors
  }
}

function resolveRuntimeSteps(nodeMap: RuntimeNodeMap): SteppedNodeGroup[] {
  const steps = resolveNodeMapSteps(nodeMap)
  if (steps.length > 0) return steps

  const defaultSection: SectionedNodeGroup = {
    id: 'default',
    label: 'Details',
    order: 10,
    nodes: Object.entries(nodeMap.nodes)
      .sort(([, left], [, right]) => (left.order ?? 0) - (right.order ?? 0))
      .map(([id, node]) => ({
        id,
        node,
        section: { id: 'default', label: 'Details', order: 10 }
      }))
  }

  return [
    {
      id: 'default',
      label: 'Details',
      order: 10,
      sections: [defaultSection]
    }
  ]
}

function toOptions(
  options: readonly {
    code: unknown
    label: string
    short?: string | null
    description?: string | null
  }[]
): NodeRuntimeOptionDto[] {
  return options.map((option) => ({
    value: String(option.code),
    label: option.label,
    ...(option.short ? { short: option.short } : {}),
    description: option.description ?? undefined
  }))
}

function dedupeOptions(options: readonly NodeRuntimeOptionDto[]): NodeRuntimeOptionDto[] {
  const seen = new Set<string>()
  return options.filter((option) => {
    if (seen.has(option.value)) return false
    seen.add(option.value)
    return true
  })
}
type ResolvedRuntimeScope = Pick<NodeRuntimeResolveResponseDto, 'mapId' | 'steps' | 'clearPaths'>
