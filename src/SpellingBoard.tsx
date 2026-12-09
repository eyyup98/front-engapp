import { createPortal } from 'react-dom'
import type { SpellingPrompt } from './study'
import type { useSpellingInteraction } from './useSpellingInteraction'

interface BoardProps {
  prompt: SpellingPrompt
  placed: (number | null)[]
  busy: boolean
  interaction: ReturnType<typeof useSpellingInteraction>
}

interface AnswerProps extends BoardProps {
  text: string | null
  correct: boolean
}

export function SpellingAnswer({ prompt, placed, text, correct, busy, interaction }: AnswerProps) {
  if (correct) {
    return <span className="spelling-complete" lang="en">{text}</span>
  }

  const { handlers, preview, selectedSlot, activateSlot } = interaction
  const letters = new Map(prompt.tiles.map(({ id, text: letter }) => [id, letter]))
  const slots: (string | { slot: number; id: number | null })[] = []
  let position = 0
  for (const fixed of prompt.slots) {
    if (fixed === null) {
      slots.push({ slot: position, id: placed[position] ?? null })
      position++
    } else slots.push(fixed)
  }
  return (
    <div className="spelling-answer" role="group" aria-label="Набранные буквы" lang="en" data-wrong={text !== null || undefined} {...handlers}>
      {slots.map((cell, index) => {
        if (typeof cell === 'string') return <span className="spelling-separator" key={index}>{cell}</span>

        const { slot, id } = cell
        const empty = id === null
        const letter = empty ? '' : letters.get(id)
        const label = empty ? `Пустая ячейка ${slot + 1}`
          : selectedSlot === undefined ? `Вернуть букву ${letter}` : `Переместить букву ${letter} в ячейку ${selectedSlot + 1}`
        return (
          <button className="spelling-slot" key={index} type="button" disabled={busy}
            data-spelling-slot={slot} data-spelling-tile={id ?? undefined} data-empty={empty || undefined}
            data-drop-target={preview?.slot === slot || undefined} data-dragging={preview?.tileId === id || undefined}
            aria-label={label} aria-pressed={empty ? slot === selectedSlot : undefined}
            onClick={() => activateSlot(slot, id)}>
            {letter}
          </button>
        )
      })}
    </div>
  )
}

export function SpellingTiles({ prompt, placed, busy, interaction }: BoardProps) {
  const { handlers, preview, activateTile } = interaction
  const occupied = new Set(placed)
  return (
    <div className="choices spelling-tiles" role="group" lang="en" aria-label="Буквы для составления слова" {...handlers}>
      {prompt.tiles.map(({ id, text }) => (
        <button className="spelling-tile" key={id} type="button" disabled={busy || occupied.has(id)}
          data-placed={occupied.has(id) || undefined} data-spelling-tile={id}
          data-dragging={preview?.tileId === id || undefined} onClick={() => activateTile(id)}>
          {text}
        </button>
      ))}
      {preview && createPortal(
        <span className="spelling-tile spelling-drag-preview" style={{ left: preview.x, top: preview.y }} aria-hidden="true">
          {preview.letter}
        </span>,
        document.body,
      )}
    </div>
  )
}
