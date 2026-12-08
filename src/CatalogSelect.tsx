import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import useAnchoredPopover from './useAnchoredPopover'
import useOutsidePointerDown from './useOutsidePointerDown'

interface Props<Value extends string> {
  label: string
  value: Value
  options: readonly { value: Value; label: string; emphasized?: boolean; dividerBefore?: boolean }[]
  onChange: (value: Value) => void
}

export default function CatalogSelect<Value extends string>({ label, value, options, onChange }: Props<Value>) {
  const id = useId()
  const field = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLUListElement>(null)
  const search = useRef({ text: '', time: 0 })
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const open = activeIndex !== null
  const selectedIndex = options.findIndex((option) => option.value === value)
  const listId = `${id}-options`

  const close = useCallback(() => {
    setActiveIndex(null)
    search.current = { text: '', time: 0 }
  }, [])
  useOutsidePointerDown(field, close, open)
  useAnchoredPopover(trigger, menu, open, close)

  useLayoutEffect(() => {
    if (activeIndex === null) return
    const list = menu.current
    const option = list?.children.item(activeIndex)
    if (!list || !(option instanceof HTMLElement)) return

    if (option.offsetTop < list.scrollTop) {
      list.scrollTop = option.offsetTop
    } else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight
    }
  }, [activeIndex])

  function select(index: number) {
    const next = options[index].value
    if (next !== value) onChange(next)
    close()
    trigger.current?.focus({ preventScroll: true })
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault()
        setActiveIndex(activeIndex === null ? selectedIndex : Math.min(activeIndex + 1, options.length - 1))
        return
      case 'ArrowUp':
        event.preventDefault()
        setActiveIndex(activeIndex === null ? selectedIndex : Math.max(activeIndex - 1, 0))
        return
      case 'Home':
      case 'End':
        event.preventDefault()
        setActiveIndex(event.key === 'Home' ? 0 : options.length - 1)
        return
      case 'Enter':
      case ' ':
        if (activeIndex !== null) {
          event.preventDefault()
          select(activeIndex)
        }
        return
      case 'Escape':
        if (open) event.preventDefault()
        close()
        return
      case 'Tab':
        close()
        return
    }

    if (event.key.length !== 1 || event.altKey || event.ctrlKey || event.metaKey) return
    const time = Date.now()
    const key = event.key.toLocaleLowerCase()
    const prefix = time - search.current.time < 600 ? search.current.text + key : key
    const match = options.findIndex((option) => option.label.toLocaleLowerCase().startsWith(prefix))
    search.current = { text: prefix, time }
    if (match >= 0) setActiveIndex(match)
  }

  return (
    <div className="catalog-select" ref={field}>
      <label id={`${id}-label`} htmlFor={id}>{label}</label>
      <button
        id={id}
        ref={trigger}
        type="button"
        className="catalog-select-trigger"
        role="combobox"
        aria-labelledby={`${id}-label`}
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? `${listId}-${activeIndex}` : undefined}
        data-emphasized={options[selectedIndex].emphasized || undefined}
        onClick={() => open ? close() : setActiveIndex(selectedIndex)}
        onKeyDown={handleKeyDown}
      >
        {options[selectedIndex].label}
      </button>
      <ul
        ref={menu}
        id={listId}
        role="listbox"
        aria-labelledby={`${id}-label`}
        className="catalog-select-menu"
        popover="manual"
        hidden={!open}
        onMouseDown={(event) => event.preventDefault()}
      >
        {options.map((option, index) => (
          <li
            key={option.value}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={value === option.value}
            data-active={index === activeIndex}
            data-emphasized={option.emphasized || undefined}
            data-divider-before={option.dividerBefore || undefined}
            onPointerMove={(event) => {
              if (event.pointerType === 'mouse') setActiveIndex(index)
            }}
            onClick={() => select(index)}
          >
            {option.label}
          </li>
        ))}
      </ul>
    </div>
  )
}
