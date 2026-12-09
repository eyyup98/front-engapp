import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { MouseEvent, PointerEvent as ReactPointerEvent } from 'react'

interface DragGesture {
  pointerId: number
  tileId: number
  letter: string
  startX: number
  startY: number
  moved: boolean
  listeners: AbortController
}

interface DragPreview {
  tileId: number
  letter: string
  x: number
  y: number
  slot: number | undefined
}

function slotAt(x: number, y: number) {
  const slot = document.elementFromPoint(x, y)?.closest<HTMLButtonElement>('button[data-spelling-slot]:enabled')
  return slot ? Number(slot.dataset.spellingSlot) : undefined
}

export function useSpellingInteraction(cardId: number, disabled: boolean, move: (tileId: number, target?: number) => void) {
  const gesture = useRef<DragGesture | null>(null)
  const suppressClick = useRef(false)
  const [preview, setPreview] = useState<DragPreview | null>(null)
  const [selection, setSelection] = useState<{ cardId: number; slot: number }>()
  const selectedSlot = selection?.cardId === cardId ? selection.slot : undefined

  const clearDrag = useCallback(() => {
    const drag = gesture.current
    if (!drag) return

    gesture.current = null
    drag.listeners.abort()
    if (drag.moved) {
      suppressClick.current = true
      setPreview(null)
    }
  }, [])

  useLayoutEffect(() => clearDrag, [cardId, disabled, clearDrag])

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || disabled) return
    clearDrag()
    suppressClick.current = false

    const tile = event.target instanceof Element
      ? event.target.closest<HTMLButtonElement>('button[data-spelling-tile]:enabled') : null
    if (!tile) return

    const listeners = new AbortController()
    gesture.current = {
      pointerId: event.pointerId,
      tileId: Number(tile.dataset.spellingTile),
      letter: tile.textContent ?? '',
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      listeners,
    }

    const options = { signal: listeners.signal, capture: true }
    document.addEventListener('pointermove', onPointerMove, options)
    document.addEventListener('pointerup', onPointerUp, options)
    document.addEventListener('pointercancel', (event) => {
      if (gesture.current?.pointerId === event.pointerId) clearDrag()
    }, options)
    document.addEventListener('pointerout', (event) => {
      if (event.pointerType === 'mouse' && event.relatedTarget === null && gesture.current?.pointerId === event.pointerId) clearDrag()
    }, options)
    window.addEventListener('blur', clearDrag, options)
  }

  function onPointerMove(event: PointerEvent) {
    const drag = gesture.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const { clientX: x, clientY: y } = event
    if (!drag.moved) {
      if (Math.hypot(x - drag.startX, y - drag.startY) < 6) return
      drag.moved = true
      setSelection(undefined)
    }
    setPreview({ tileId: drag.tileId, letter: drag.letter, x, y, slot: slotAt(x, y) })
  }

  function onPointerUp(event: PointerEvent) {
    const drag = gesture.current
    if (!drag || drag.pointerId !== event.pointerId) return
    clearDrag()

    if (!drag.moved || disabled) return
    const slot = slotAt(event.clientX, event.clientY)
    if (slot !== undefined) move(drag.tileId, slot)
  }

  function onClickCapture(event: MouseEvent<HTMLDivElement>) {
    if (!suppressClick.current || event.detail === 0) return
    // A touch drag can still deliver a click to the source after a drop.
    suppressClick.current = false
    event.preventDefault()
    event.stopPropagation()
  }

  function activateTile(tileId: number) {
    move(tileId, selectedSlot)
    setSelection(undefined)
  }

  function activateSlot(index: number, tileId: number | null) {
    if (tileId === null) setSelection(selectedSlot === index ? undefined : { cardId, slot: index })
    else activateTile(tileId)
  }

  return {
    handlers: { onPointerDown, onClickCapture },
    preview, selectedSlot, activateSlot, activateTile,
  }
}
