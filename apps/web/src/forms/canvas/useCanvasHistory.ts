import { startTransition, useEffect, useRef, useState } from 'react'
import { isRecord } from '../utils/valueGuards'

type Values = Record<string, unknown>

type HistoryForm = {
  state: { values: Values }
  store: { subscribe(listener: () => void): { unsubscribe(): void } }
  setFieldValue(field: string, value: unknown): void
}

/**
 * Whether the author types text into this element, which then has an undo of its own. A switch, a
 * choice and a searched list do not: what they change is a step of the canvas.
 */
export const isTextEntry = (element: unknown) =>
  element instanceof Element &&
  element.closest(
    'input:not([readonly], [type="checkbox"], [type="radio"], [aria-haspopup]), textarea, [contenteditable="true"]'
  ) !== null

/**
 * One history over the whole form value. A step is what one action changed: everything written in
 * the same turn, everything written inside `group`, or a run of typing in one field. `forget` takes
 * out of a kept value what was only written to be shown, so that no step brings it back.
 */
export function useCanvasHistory(form: HistoryForm, forget: (values: Values) => Values) {
  const history = useRef<{
    past: Values[]
    future: Values[]
    present: Values
    isStepOpen: boolean
    isSilent: boolean
    groups: number
    typedAt: string | undefined
  }>({
    past: [],
    future: [],
    present: form.state.values,
    isStepOpen: false,
    isSilent: false,
    groups: 0,
    typedAt: undefined
  }).current
  // Booleans, so that a step added to steps already there draws nothing again.
  const [canUndo, setCanUndo] = useState(false)
  const [canRedo, setCanRedo] = useState(false)
  // Behind the typing that starts a step, like the rest of the canvas.
  const report = () =>
    startTransition(() => {
      setCanUndo(history.past.length > 0)
      setCanRedo(history.future.length > 0)
    })

  useEffect(() => {
    history.present = form.state.values
    const subscription = form.store.subscribe(() => {
      const next = form.state.values
      const previous = history.present
      if (next === previous) return
      const change = findChange(previous, next)
      history.present = next
      if (history.isSilent || change === undefined) return

      // Typing on in the field that changed last adds to the same step.
      const continuesTyping = change === history.typedAt && isTextEntry(document.activeElement)
      history.typedAt = change === SEVERAL ? undefined : change
      if (history.isStepOpen || continuesTyping) return

      history.past.push(forget(previous))
      history.future = []
      history.isStepOpen = true
      queueMicrotask(() => {
        if (!history.groups) history.isStepOpen = false
      })
      report()
    })
    return () => subscription.unsubscribe()
  }, [form])

  const silently = (apply: () => void) => {
    history.isSilent = true
    try {
      apply()
    } finally {
      history.isSilent = false
    }
  }
  const restore = (from: Values[], to: Values[]) => {
    const target = from.pop()
    if (!target) return
    to.push(forget(history.present))
    history.typedAt = undefined
    silently(() => {
      const current = form.state.values
      for (const key of new Set([...Object.keys(current), ...Object.keys(target)])) {
        if (current[key] !== target[key]) form.setFieldValue(key, target[key])
      }
    })
    report()
  }

  return {
    canUndo,
    canRedo,
    undo: () => restore(history.past, history.future),
    redo: () => restore(history.future, history.past),
    /** Writes that are not the author's doing, such as the blank a setting is given to show. */
    silently,
    /** Everything written until `apply` settles is one step. */
    group: async <TResult>(apply: () => Promise<TResult>) => {
      history.groups += 1
      try {
        return await apply()
      } finally {
        history.groups -= 1
        if (!history.groups) history.isStepOpen = false
      }
    }
  }
}

const SEVERAL = Symbol('several')

/** Whether one value differs and every entry is where it was, as after typing or a choice. */
export const changesOneValue = (before: Values, after: Values) => {
  const change = findChange(before, after)
  return change !== undefined && change !== SEVERAL
}

/** Where two values differ: nowhere, at one path, or in several places. */
function findChange(
  before: unknown,
  after: unknown,
  path = ''
): string | typeof SEVERAL | undefined {
  if (before === after) return undefined
  let pairs: [key: string, before: unknown, after: unknown][]
  if (Array.isArray(before) && Array.isArray(after)) {
    if (before.length !== after.length) return SEVERAL
    pairs = before.map((item, index) => [String(index), item, after[index]])
  } else if (isRecord(before) && isRecord(after))
    pairs = [...new Set([...Object.keys(before), ...Object.keys(after)])].map((key) => [
      key,
      before[key],
      after[key]
    ])
  else return path

  let found: string | typeof SEVERAL | undefined
  for (const [key, held, next] of pairs) {
    const change = findChange(held, next, path ? `${path}.${key}` : key)
    if (change === undefined) continue
    if (found !== undefined || change === SEVERAL) return SEVERAL
    found = change
  }
  return found
}
