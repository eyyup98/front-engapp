import { useEffect } from 'react'
import type { RefObject } from 'react'

export default function useOutsidePointerDown(
  ref: RefObject<HTMLElement | null>,
  onOutside: () => void,
  enabled = true,
) {
  useEffect(() => {
    if (!enabled) return

    function handlePointerDown(event: PointerEvent) {
      const element = ref.current
      if (element && event.target instanceof Node && !element.contains(event.target)) onOutside()
    }

    document.addEventListener('pointerdown', handlePointerDown, true)
    return () => document.removeEventListener('pointerdown', handlePointerDown, true)
  }, [ref, onOutside, enabled])
}
