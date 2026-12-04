export type Mode = 'mixed' | 'ru' | 'en'
export type Direction = 'en_ru' | 'ru_en'
export type Accent = 'en-GB' | 'en-US'
export type WordAction = 'learned' | 'relearn'

export interface Recording {
  url: string
  source: string
  license: string
  license_url: string
  attribution: string
}

export interface Word {
  id: number
  english: string
  russian: string
  ipa: string | null
  level: string | null
  audio: Partial<Record<Accent, Recording>> | null
}

export interface Card {
  id: number
  kind: 'learning' | 'review'
  direction: Direction
  word: Word
  prompt: string
  options: { id: number; text: string }[]
  answer_id: number
}

export interface StudyPacket {
  id: string
  mode: Mode
  prepared_at: string
  cards: Card[]
}

export interface Presentation {
  card_id: number
  shown_at: string
  revealed_at?: string
  answer?: { option_id: number; at: string }
  confirmed_at?: string
  action?: { type: WordAction; at: string }
}

export type Counts = Record<'shown' | 'correct' | 'incorrect' | 'hinted' | 'learned' | 'relearning', number>
type Reason = 'completed' | 'early'

export interface StudySummary extends Counts {
  session_id: string
  reason: Reason
}

export interface Attempt {
  userId: number
  revision: number
  packet: StudyPacket
  phase: 'preparing' | 'active' | 'paused' | 'finished'
  index: number
  history: Presentation[]
  skippedWordIds: number[]
  completion?: { body: string; summary: StudySummary | null; openNext: boolean }
}

function showCard(attempt: Attempt, index: number, at: string): Attempt {
  const { id } = attempt.packet.cards[index]
  return {
    ...attempt,
    index,
    phase: 'active',
    history: [...attempt.history, { card_id: id, shown_at: at }],
  }
}

export function start(attempt: Attempt): Attempt {
  if (attempt.phase !== 'preparing' || attempt.packet.cards.length === 0) return attempt
  return showCard(attempt, 0, new Date().toISOString())
}

export function finish(attempt: Attempt, reason: Reason, openNext = false): Attempt {
  if (attempt.phase !== 'active' && attempt.phase !== 'paused') return attempt
  return {
    ...attempt,
    phase: 'finished',
    completion: {
      body: JSON.stringify({ reason, presentations: attempt.history }),
      summary: null,
      openNext,
    },
  }
}

function advance(attempt: Attempt, at: string): Attempt {
  const skipped = new Set(attempt.skippedWordIds)
  const { cards } = attempt.packet

  for (let index = attempt.index + 1; index < cards.length; index++) {
    const card = cards[index]
    if (card.kind !== 'learning' || !skipped.has(card.word.id)) return showCard(attempt, index, at)
  }

  return finish(attempt, 'completed')
}

function editPresentation(attempt: Attempt, change: Partial<Presentation>): Attempt {
  const last = attempt.history.at(-1)
  if (!last) return attempt
  return { ...attempt, history: [...attempt.history.slice(0, -1), { ...last, ...change }] }
}

export function chooseAnswer(attempt: Attempt, optionId: number): Attempt {
  if (attempt.phase !== 'active') return attempt
  const card = attempt.packet.cards[attempt.index]
  const presentation = attempt.history.at(-1)
  if (!presentation || !card.options.some((option) => option.id === optionId)) return attempt

  const at = new Date().toISOString()
  if (!presentation.answer) return editPresentation(attempt, { answer: { option_id: optionId, at } })
  if (presentation.answer.option_id !== card.answer_id && optionId === card.answer_id) {
    return advance(editPresentation(attempt, { confirmed_at: at }), at)
  }
  return attempt
}

export function stepAfterCorrect(attempt: Attempt): Attempt {
  if (attempt.phase !== 'active') return attempt
  const card = attempt.packet.cards[attempt.index]
  if (attempt.history.at(-1)?.answer?.option_id !== card.answer_id) return attempt
  return advance(attempt, new Date().toISOString())
}

export function reveal(attempt: Attempt): Attempt {
  if (attempt.phase !== 'active' || attempt.history.at(-1)?.revealed_at) return attempt
  return editPresentation(attempt, { revealed_at: new Date().toISOString() })
}

export function changeWordStatus(attempt: Attempt, type: WordAction): Attempt {
  if (attempt.phase !== 'active') return attempt
  const card = attempt.packet.cards[attempt.index]
  const presentation = attempt.history.at(-1)
  if (!presentation || presentation.answer || type !== (card.kind === 'learning' ? 'learned' : 'relearn')) {
    return attempt
  }

  const at = new Date().toISOString()
  const next = editPresentation(attempt, { action: { type, at } })
  if (type === 'learned') next.skippedWordIds = [...attempt.skippedWordIds, card.word.id]
  return advance(next, at)
}

export function cardTotal(attempt: Attempt): number {
  const skipped = new Set(attempt.skippedWordIds)
  const remaining = attempt.packet.cards.slice(attempt.index + 1)
  return attempt.history.length + remaining.filter((card) => card.kind === 'review' || !skipped.has(card.word.id)).length
}

export function summarize(attempt: Attempt): Counts {
  const cards = new Map(attempt.packet.cards.map((card) => [card.id, card]))
  const counts = { shown: 0, correct: 0, incorrect: 0, hinted: 0, learned: 0, relearning: 0 }
  for (const { answer, revealed_at, action, card_id } of attempt.history) {
    counts.shown++
    if (action) counts[action.type === 'learned' ? 'learned' : 'relearning']++
    if (!answer) continue
    if (answer.option_id !== cards.get(card_id)?.answer_id) counts.incorrect++
    else if (revealed_at && revealed_at <= answer.at) counts.hinted++
    else counts.correct++
  }
  return counts
}
