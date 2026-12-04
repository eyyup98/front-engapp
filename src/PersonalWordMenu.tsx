import { useEffect, useId, useRef, useState } from 'react'

interface Props {
  english: string
  disabled: boolean
  onEdit: () => void
  onDelete: () => void
}

export default function PersonalWordMenu({ english, disabled, onEdit, onDelete }: Props) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    const close = () => menu.current?.hidePopover()
    document.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [open])

  function choose(action: () => void) {
    menu.current?.hidePopover()
    trigger.current?.focus()
    action()
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="text-button catalog-action catalog-menu-trigger"
        aria-label="Действия со словом"
        title="Действия со словом"
        aria-controls={id}
        aria-expanded={open}
        popoverTarget={id}
        disabled={disabled}
        onClick={(event) => {
          const element = menu.current
          if (!element) return
          const rect = event.currentTarget.getBoundingClientRect()
          const above = window.innerHeight - rect.bottom < 94
          element.style.setProperty('--word-menu-right', `${window.innerWidth - rect.right}px`)
          element.style.top = `${above ? rect.top - 6 : rect.bottom + 6}px`
          element.style.translate = above ? '0 -100%' : ''
        }}
      >
        <span aria-hidden="true">⋯</span>
        Действия
      </button>
      <div
        ref={menu}
        id={id}
        className="catalog-word-menu"
        popover="auto"
        role="group"
        aria-label={`Действия с карточкой «${english}»`}
        onToggle={(event) => setOpen(event.newState === 'open')}
      >
        <button type="button" className="text-button" onClick={() => choose(onEdit)}>Редактировать</button>
        <button type="button" className="text-button catalog-delete-action" onClick={() => choose(onDelete)}>Удалить</button>
      </div>
    </>
  )
}
