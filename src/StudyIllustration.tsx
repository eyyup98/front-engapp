import { useEffect, useLayoutEffect, useState } from 'react'
import type { RefObject } from 'react'
import { readIllustration } from './offline'

export default function StudyIllustration({ url, card, compact }: { url: string; card: RefObject<HTMLElement | null>; compact: boolean }) {
  const [src, setSrc] = useState<string | null>(null)
  const [height, setHeight] = useState(0)

  useEffect(() => {
    let active = true
    let objectUrl: string | undefined
    void readIllustration(url).then(async (blob) => {
      if (active && blob?.size) {
        objectUrl = URL.createObjectURL(blob)
        const image = new Image()
        image.src = objectUrl
        await image.decode()
        if (active) setSrc(objectUrl)
      }
    }).catch(() => {
      // An illustration is optional and may be absent from an offline package.
    })

    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [url])

  useLayoutEffect(() => {
    if (!src) return
    const element = card.current
    const screen = element?.closest('.study-screen')
    if (!element || !screen) return
    const shell = screen.closest('.app-shell')
    const header = shell?.querySelector('.app-header')
    const row = element.closest<HTMLElement>('.study-row')
    const choices = screen.querySelector('.choices')
    const footer = screen.querySelector('.study-footer')
    const measure = () => {
      const style = getComputedStyle(screen)
      const gap = parseFloat(style.getPropertyValue('--study-illustration-gap'))
      const maximum = parseFloat(style.getPropertyValue('--study-illustration-max-height'))

      if (compact && shell && row && choices && footer) {
        const viewportHeight = window.visualViewport?.height ?? window.innerHeight
        const screenTop = screen.getBoundingClientRect().top + window.scrollY
        const bottomPadding = parseFloat(getComputedStyle(shell).paddingBottom)
        const rowHeight = row.getBoundingClientRect().height - parseFloat(getComputedStyle(row).paddingTop)
        const contentHeight = rowHeight + choices.getBoundingClientRect().height + footer.getBoundingClientRect().height
          + 2 * parseFloat(style.rowGap)
        const space = viewportHeight - screenTop - bottomPadding - contentHeight - gap
        const minimum = parseFloat(style.getPropertyValue('--study-illustration-min-height'))
        const limit = Math.min(maximum, Math.floor(row.clientWidth * .56))
        const size = `${Math.min(limit, Math.max(minimum, Math.floor(space)))}px`
        if (row.style.getPropertyValue('--study-illustration-height') !== size) {
          row.style.setProperty('--study-illustration-height', size)
        }
        return
      }

      const top = header && !screen.previousElementSibling
        ? header.getBoundingClientRect().bottom + 8
        : screen.getBoundingClientRect().top
      const space = element.getBoundingClientRect().top - top - gap
      setHeight(Math.max(0, Math.min(maximum, Math.floor(space))))
    }
    const observer = new ResizeObserver(measure)
    observer.observe(screen)
    observer.observe(element)
    if (header) observer.observe(header)
    if (choices) observer.observe(choices)
    if (compact && row) observer.observe(row)
    if (compact && footer) observer.observe(footer)
    measure()
    window.addEventListener('resize', measure)
    if (compact) window.visualViewport?.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
      window.visualViewport?.removeEventListener('resize', measure)
      row?.style.removeProperty('--study-illustration-height')
    }
  }, [card, compact, src])

  return src && (compact || height >= 16) ? (
    <img className="study-illustration" src={src} alt="" style={compact ? undefined : { maxHeight: height }} onError={() => setSrc(null)} />
  ) : null
}
