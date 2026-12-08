import { useLayoutEffect } from 'react'
import type { RefObject } from 'react'

export default function useAnchoredPopover(
  anchorRef: RefObject<HTMLElement | null>,
  popoverRef: RefObject<HTMLElement | null>,
  open: boolean,
  close: () => void,
) {
  useLayoutEffect(() => {
    const anchor = anchorRef.current
    const popover = popoverRef.current
    if (!open || !anchor || !popover || typeof popover.showPopover !== 'function') return

    const viewport = document.documentElement
    const gap = 6
    const edge = 8
    popover.showPopover()

    const position = () => {
      const bounds = anchor.getBoundingClientRect()
      if (bounds.bottom <= 0 || bounds.top >= viewport.clientHeight) {
        close()
        return
      }

      const spaceBelow = viewport.clientHeight - bounds.bottom - gap - edge
      const spaceAbove = bounds.top - gap - edge
      popover.style.setProperty('--popover-trigger-width', `${bounds.width}px`)
      popover.style.maxWidth = `${Math.max(0, viewport.clientWidth - 2 * edge)}px`
      popover.style.removeProperty('--popover-space')

      const above = spaceBelow < popover.offsetHeight && spaceAbove > spaceBelow
      const left = Math.min(Math.max(edge, bounds.left), viewport.clientWidth - popover.offsetWidth - edge)
      popover.style.left = `${left}px`
      popover.style.top = `${above ? bounds.top - gap : bounds.bottom + gap}px`
      popover.style.translate = above ? '0 -100%' : ''
      popover.style.setProperty('--popover-space', `${Math.max(0, above ? spaceAbove : spaceBelow)}px`)
    }

    let frame = 0
    function schedulePosition(event: Event) {
      if (event.target === popover || frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        position()
      })
    }

    position()
    document.addEventListener('scroll', schedulePosition, true)
    window.addEventListener('resize', schedulePosition)
    return () => {
      window.cancelAnimationFrame(frame)
      document.removeEventListener('scroll', schedulePosition, true)
      window.removeEventListener('resize', schedulePosition)
      if (popover.matches(':popover-open')) popover.hidePopover()
    }
  }, [anchorRef, popoverRef, open, close])
}
