import { useCallback, useId, useRef, useState } from 'react'
import useAnchoredPopover from './useAnchoredPopover'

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
  const close = useCallback(() => menu.current?.hidePopover(), [])
  useAnchoredPopover(trigger, menu, open, close, 'end')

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
