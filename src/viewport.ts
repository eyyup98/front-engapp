import { useLayoutEffect, useSyncExternalStore } from 'react'

const compactLayout = window.matchMedia('(max-width: 640px)')

function subscribeToCompactLayout(update: () => void) {
  compactLayout.addEventListener('change', update)
  return () => compactLayout.removeEventListener('change', update)
}

export function useCompactLayout() {
  return useSyncExternalStore(subscribeToCompactLayout, () => compactLayout.matches)
}

export function visibleViewport() {
  const viewport = window.visualViewport
  const left = viewport?.offsetLeft ?? 0
  const top = viewport?.offsetTop ?? 0
  const width = viewport?.width ?? document.documentElement.clientWidth
  const height = viewport?.height ?? document.documentElement.clientHeight

  return { left, top, width, height, right: left + width, bottom: top + height }
}

export function useVisualViewport() {
  useLayoutEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return

    const style = document.documentElement.style
    const properties = ['left', 'top', 'width', 'height'] as const
    function update() {
      const bounds = visibleViewport()
      for (const property of properties) {
        style.setProperty(`--visible-viewport-${property}`, `${bounds[property]}px`)
      }
    }

    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
      for (const property of properties) style.removeProperty(`--visible-viewport-${property}`)
    }
  }, [])
}
