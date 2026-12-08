import type { SpellingPrompt } from './study'

interface AnswerProps {
  prompt: SpellingPrompt
  placed: (number | null)[]
  text: string | null
  correct: boolean
  busy: boolean
  onTile: (id: number) => void
  onConfirm: () => void
}

export function SpellingAnswer({ prompt, placed, text, correct, busy, onTile, onConfirm }: AnswerProps) {
  if (correct) {
    return (
      <button type="button" className="spelling-complete" lang="en" disabled={busy} onClick={onConfirm}
        aria-label={text + '. Следующее задание'}>
        {text}
      </button>
    )
  }

  const letters = new Map(prompt.tiles.map(({ id, text: letter }) => [id, letter]))
  const slots: (string | number | null)[] = []
  let position = 0
  for (const slot of prompt.slots) {
    slots.push(slot ?? placed[position++])
  }
  return (
    <div className="spelling-answer" role="group" aria-label="Набранные буквы" lang="en" data-wrong={text !== null || undefined}>
      {slots.map((slot, index) => {
        if (typeof slot === 'string') return <span className="spelling-separator" key={index}>{slot}</span>
        if (slot === null) return <span className="spelling-slot" key={index} aria-hidden="true" />
        return (
          <button className="spelling-slot" key={index} type="button" disabled={busy}
            aria-label={'Вернуть букву ' + letters.get(slot)} onClick={() => onTile(slot)}>
            {letters.get(slot)}
          </button>
        )
      })}
    </div>
  )
}

interface TilesProps {
  prompt: SpellingPrompt
  placed: (number | null)[]
  busy: boolean
  onTile: (id: number) => void
}

export function SpellingTiles({ prompt, placed, busy, onTile }: TilesProps) {
  const occupied = new Set(placed)
  return (
    <div className="choices spelling-tiles" role="group" lang="en" aria-label="Буквы для составления слова">
      {prompt.tiles.map(({ id, text }) => (
        <button className="spelling-tile" key={id} type="button" disabled={busy || occupied.has(id)}
          data-placed={occupied.has(id) || undefined} onClick={() => onTile(id)}>
          {text}
        </button>
      ))}
    </div>
  )
}
