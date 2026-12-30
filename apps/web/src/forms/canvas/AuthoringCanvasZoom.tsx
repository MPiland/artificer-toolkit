import { useEffect, useRef } from 'react'
import { useViewport } from '@xyflow/react'

/** Says the zoom in CSS: a dragged row is lifted out of the scaled canvas and needs it back. */
export function AuthoringCanvasZoom() {
  const { zoom } = useViewport()
  const ref = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    ref.current?.parentElement?.style.setProperty('--canvas-zoom', String(zoom))
  }, [zoom])

  return <span ref={ref} hidden />
}
