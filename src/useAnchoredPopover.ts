import { useLayoutEffect } from 'react'
import type { RefObject } from 'react'
import { visibleViewport } from './viewport'

export default function useAnchoredPopover(
  anchorRef: RefObject<HTMLElement | null>,
  popoverRef: RefObject<HTMLElement | null>,
  open: boolean,
  close: () => void,
  align: 'start' | 'end' = 'start',
) {
  useLayoutEffect(() => {
    const anchor = anchorRef.current
    const popover = popoverRef.current
    if (!open || !anchor || !popover || typeof popover.showPopover !== 'function') return

    const visualViewport = window.visualViewport
    const gap = 6
    const edge = 8
    if (!popover.matches(':popover-open')) popover.showPopover()

    const position = () => {
      const bounds = anchor.getBoundingClientRect()
      const viewport = visibleViewport()
      if (bounds.bottom <= viewport.top || bounds.top >= viewport.bottom) {
        close()
        return
      }

      const spaceBelow = viewport.bottom - bounds.bottom - gap - edge
      const spaceAbove = bounds.top - viewport.top - gap - edge
      popover.style.setProperty('--popover-trigger-width', `${bounds.width}px`)
      popover.style.maxWidth = `${Math.max(0, viewport.width - 2 * edge)}px`
      popover.style.removeProperty('--popover-space')

      const above = spaceBelow < popover.offsetHeight && spaceAbove > spaceBelow
      const anchoredLeft = align === 'end' ? bounds.right - popover.offsetWidth : bounds.left
      const left = Math.min(Math.max(viewport.left + edge, anchoredLeft), viewport.right - popover.offsetWidth - edge)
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
    visualViewport?.addEventListener('resize', schedulePosition)
    visualViewport?.addEventListener('scroll', schedulePosition)
    return () => {
      window.cancelAnimationFrame(frame)
      document.removeEventListener('scroll', schedulePosition, true)
      window.removeEventListener('resize', schedulePosition)
      visualViewport?.removeEventListener('resize', schedulePosition)
      visualViewport?.removeEventListener('scroll', schedulePosition)
      if (popover.matches(':popover-open')) popover.hidePopover()
    }
  }, [anchorRef, popoverRef, open, close, align])
}
