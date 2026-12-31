/** Import for its effect: jsdom has no layout, and the canvas waits for one. */

// The rich text editor asks for these while it applies typing.
const noRects = () => [] as unknown as DOMRectList
Object.assign(Range.prototype, {
  getClientRects: noRects,
  getBoundingClientRect: () => new DOMRect()
})
Object.assign(Text.prototype, { getClientRects: noRects })
document.elementFromPoint = () => null

// React Flow keeps a node hidden until it has been measured.
Object.defineProperties(HTMLElement.prototype, {
  offsetWidth: { configurable: true, get: () => 288 },
  offsetHeight: { configurable: true, get: () => 160 }
})
globalThis.ResizeObserver = class implements ResizeObserver {
  constructor(private readonly callback: ResizeObserverCallback) {}
  observe(target: Element) {
    const contentRect = target.getBoundingClientRect()
    queueMicrotask(() => this.callback([{ contentRect, target } as ResizeObserverEntry], this))
  }
  unobserve() {}
  disconnect() {}
}
globalThis.DOMMatrixReadOnly = class {
  m22 = 1
} as unknown as typeof DOMMatrixReadOnly
