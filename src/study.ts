export const studyMethods = ['ru_card', 'en_card', 'listening', 'spelling'] as const
export type StudyMethod = (typeof studyMethods)[number]
export type Accent = 'en-GB' | 'en-US'
export type TasksPerWord = 'all' | 'one'

export interface StudySettings {
  methods: StudyMethod[]
  accent: Accent
  tasks_per_word: TasksPerWord
  show_illustrations: boolean
}

export const defaultStudySettings: StudySettings = { methods: ['ru_card', 'en_card'], accent: 'en-GB', tasks_per_word: 'all', show_illustrations: true }

type Mode = 'mixed' | 'ru' | 'en' | 'methods'
export type Direction = 'en_ru' | 'ru_en'
export type WordAction = 'learned' | 'relearn'

export interface Recording {
  url: string
  source: string
  license: string | null
  license_url: string | null
  attribution: string
}

export interface Word {
  id: number
  english: string
  russian: string
  ipa: string | null
  level: string | null
  audio: Record<string, Recording> | null
  image_url?: string
}

export interface Card {
  id: number
  translation_id?: number
  kind: 'learning' | 'review'
  method?: StudyMethod
  direction: Direction
  word: Word
  prompt: string
  options: { id: number; text: string }[]
  answer_id: number
  spelling?: SpellingPrompt
}

export interface SpellingPrompt {
  slots: (string | null)[]
  tiles: { id: number; text: string }[]
}

export interface StudyPacket {
  id: string
  mode: Mode
  prepared_at: string
  cards: Card[]
  accent?: Accent
}

type Answer = { option_id: number; at: string } | { tile_ids: number[]; at: string }

export interface Presentation {
  card_id: number
  shown_at: string
  revealed_at?: string
  answer?: Answer
  confirmed_at?: string
  corrected_tiles?: number[]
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
  skippedTranslationIds?: number[]
  spellingSlots?: (number | null)[]
  accent?: string
  completion?: { body: string; summary?: StudySummary | null }
}

function showCard(attempt: Attempt, index: number, at: string): Attempt {
  const { id } = attempt.packet.cards[index]
  return {
    ...attempt,
    index,
    phase: 'active',
    spellingSlots: undefined,
    history: [...attempt.history, { card_id: id, shown_at: at }],
  }
}

export function start(attempt: Attempt): Attempt {
  if (attempt.phase !== 'preparing' || attempt.packet.cards.length === 0) return attempt
  return showCard(attempt, 0, new Date().toISOString())
}

export function finish(attempt: Attempt, reason: Reason): Attempt {
  if (attempt.phase !== 'active' && attempt.phase !== 'paused') return attempt
  return {
    ...attempt,
    phase: 'finished',
    completion: { body: JSON.stringify({ reason, presentations: attempt.history }) },
  }
}

function advance(attempt: Attempt, at: string): Attempt {
  const { cards } = attempt.packet

  for (let index = attempt.index + 1; index < cards.length; index++) {
    const card = cards[index]
    if (!isSkipped(attempt, card)) return showCard(attempt, index, at)
  }

  return finish(attempt, 'completed')
}

function isSkipped(attempt: Attempt, card: Card): boolean {
  return card.translation_id === undefined
    ? attempt.skippedWordIds.includes(card.word.id)
    : (attempt.skippedTranslationIds ?? []).includes(card.translation_id)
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
  if (!presentation.confirmed_at && selectedOption(presentation) !== card.answer_id && optionId === card.answer_id) {
    return editPresentation(attempt, { confirmed_at: at })
  }
  return attempt
}

export function selectedOption(presentation?: Presentation): number | undefined {
  const answer = presentation?.answer
  return answer && 'option_id' in answer ? answer.option_id : undefined
}

export function hasAcceptedAnswer(attempt: Attempt): boolean {
  const presentation = attempt.history.at(-1)
  if (!presentation?.answer) return false
  const card = attempt.packet.cards[attempt.index]
  if (card.spelling) {
    return Boolean(attempt.spellingSlots && spellingText(card.spelling, attempt.spellingSlots) === card.word.english)
  }
  return Boolean(presentation.confirmed_at) || selectedOption(presentation) === card.answer_id
}

export function spellingSelection(prompt: SpellingPrompt, placed?: (number | null)[]): (number | null)[] {
  return placed ?? Array.from({ length: prompt.tiles.length }, () => null)
}

export function spellingText(prompt: SpellingPrompt, placed: (number | null)[]): string | null {
  if (placed.length !== prompt.tiles.length || !placed.every((id) => id !== null)) return null
  const letters = new Map(prompt.tiles.map(({ id, text }) => [id, text]))
  let index = 0
  let text = ''
  for (const slot of prompt.slots) {
    const character = slot ?? letters.get(placed[index++])
    if (character === undefined) return null
    text += character
  }
  return text
}

export function moveSpellingTile(attempt: Attempt, tileId: number, target?: number): Attempt {
  const card = attempt.packet.cards[attempt.index]
  const prompt = card.spelling
  const presentation = attempt.history.at(-1)
  if (attempt.phase !== 'active' || !prompt || !presentation || !prompt.tiles.some(({ id }) => id === tileId)) return attempt

  const placed = spellingSelection(prompt, attempt.spellingSlots)
  if (spellingText(prompt, placed) === card.word.english) return attempt
  const source = placed.indexOf(tileId)
  const position = target ?? (source >= 0 ? source : placed.indexOf(null))
  if (!Number.isInteger(position) || position < 0 || position >= placed.length || target === source) return attempt

  const next = [...placed]
  if (source >= 0) next[source] = target === undefined ? null : placed[position]
  if (target !== undefined || source === -1) next[position] = tileId
  const updated = { ...attempt, spellingSlots: next }
  if (next.includes(null)) return updated

  const at = new Date().toISOString()
  const tiles = next.filter((id) => id !== null)
  if (!presentation.answer) return editPresentation(updated, { answer: { tile_ids: tiles, at } })
  if (spellingText(prompt, next) !== card.word.english) return updated
  return editPresentation(updated, { confirmed_at: at, corrected_tiles: tiles })
}

export function stepAfterCorrect(attempt: Attempt): Attempt {
  if (attempt.phase !== 'active' || !hasAcceptedAnswer(attempt)) return attempt
  const card = attempt.packet.cards[attempt.index]
  const placed = attempt.spellingSlots
  const presentation = attempt.history.at(-1)
  const answer = presentation?.answer
  const at = new Date().toISOString()

  // Older saved attempts could have a solved board with confirmation still pending.
  if (card.spelling && placed && answer && 'tile_ids' in answer && !presentation?.confirmed_at
    && spellingText(card.spelling, answer.tile_ids) !== card.word.english) {
    return advance(editPresentation(attempt, { confirmed_at: at, corrected_tiles: placed.filter((id) => id !== null) }), at)
  }
  return advance(attempt, at)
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
  if (type === 'learned') {
    if (card.translation_id === undefined) next.skippedWordIds = [...attempt.skippedWordIds, card.word.id]
    else next.skippedTranslationIds = [...(attempt.skippedTranslationIds ?? []), card.translation_id]
  }
  return advance(next, at)
}

export function cardTotal(attempt: Attempt): number {
  const remaining = attempt.packet.cards.slice(attempt.index + 1)
  return attempt.history.length + remaining.filter((card) => !isSkipped(attempt, card)).length
}

export function summarize(attempt: Attempt): Counts {
  const cards = new Map(attempt.packet.cards.map((card) => [card.id, card]))
  const counts = { shown: 0, correct: 0, incorrect: 0, hinted: 0, learned: 0, relearning: 0 }
  for (const { answer, revealed_at, action, card_id } of attempt.history) {
    counts.shown++
    if (action) counts[action.type === 'learned' ? 'learned' : 'relearning']++
    if (!answer) continue
    const card = cards.get(card_id)
    const correct = 'option_id' in answer ? answer.option_id === card?.answer_id
      : card?.spelling && spellingText(card.spelling, answer.tile_ids) === card.word.english
    if (!correct) counts.incorrect++
    else if (revealed_at && revealed_at <= answer.at) counts.hinted++
    else counts.correct++
  }
  return counts
}
