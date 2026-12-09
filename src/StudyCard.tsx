import { useEffect, useLayoutEffect, useRef } from 'react'
import Pronunciation from './Pronunciation'
import { usePronunciation } from './usePronunciation'
import type { PlayAnswer } from './usePronunciation'
import { SpellingAnswer, SpellingTiles } from './SpellingBoard'
import { cardTotal, hasAcceptedAnswer, selectedOption, spellingSelection, spellingText } from './study'
import type { Attempt, WordAction } from './study'
import { useCompactLayout } from './viewport'

interface Props {
  attempt: Attempt
  busy: boolean
  learnedFeedbackRevision: number | null
  onAnswer: (id: number, play?: PlayAnswer) => void
  onSpellingTile: (id: number, play: PlayAnswer) => void
  onAdvance: (attempt: Attempt) => void
  onAccent: (accent: string) => void
  onReveal: () => void
  onStatus: (type: WordAction) => void
  onPause: () => void
}

function fitPrompt(heading: HTMLHeadingElement, width: number) {
  // Measure the widest unbroken part of the text with the card's actual typography.
  const measure = heading.cloneNode(true) as HTMLHeadingElement
  measure.classList.add('card-prompt-measure')
  measure.setAttribute('aria-hidden', 'true')
  measure.style.removeProperty('font-size')
  delete measure.dataset.breakWord
  heading.after(measure)

  try {
    delete heading.dataset.breakWord
    const fits = () => measure.getBoundingClientRect().width <= width
    if (fits()) {
      heading.style.removeProperty('font-size')
      return
    }

    let upperBound = parseFloat(getComputedStyle(measure).fontSize)
    measure.style.fontSize = 'var(--card-prompt-min-size)'
    let fittedSize = parseFloat(getComputedStyle(measure).fontSize)
    if (fits()) {
      while (upperBound - fittedSize > .5) {
        const size = (fittedSize + upperBound) / 2
        measure.style.fontSize = `${size}px`
        if (fits()) fittedSize = size
        else upperBound = size
      }
    } else {
      heading.dataset.breakWord = 'true'
    }
    heading.style.fontSize = `${fittedSize}px`
  } finally {
    measure.remove()
  }
}

export default function StudyCard({ attempt, busy, learnedFeedbackRevision, onAnswer, onSpellingTile, onAdvance, onAccent, onReveal, onStatus, onPause }: Props) {
  const compact = useCompactLayout()
  const card = attempt.packet.cards[attempt.index]
  const prompt = useRef<HTMLHeadingElement>(null)
  const displayedCard = useRef(card)
  const presentation = attempt.history.at(-1)
  const previousPresentation = attempt.history.at(-2)
  const revealed = Boolean(presentation?.revealed_at)
  const firstAnswer = selectedOption(presentation)
  const listening = card.method === 'listening'
  const spelling = card.spelling
  const placed = spelling ? spellingSelection(spelling, attempt.spellingSlots) : []
  const assembled = spelling ? spellingText(spelling, placed) : null
  const correct = hasAcceptedAnswer(attempt)
  const wrong = spelling ? assembled !== null && !correct : firstAnswer !== undefined && firstAnswer !== card.answer_id
  const spellingCorrect = spelling && correct
  const feedback = spellingCorrect ? 'Слово составлено верно' : learnedFeedbackRevision !== null ? 'Слово выучено' : null
  const englishPrompt = card.direction === 'en_ru'
  const action = card.kind === 'learning' ? 'learned' : 'relearn'
  const preferred = attempt.accent ?? attempt.packet.accent ?? 'en-GB'
  const player = usePronunciation(card, preferred, listening && !correct)
  const answerBusy = busy || !player.ready
  const audioControls = <Pronunciation player={player} listening={listening} disabled={busy || correct} onAccent={onAccent} />
  const useTile = (id: number) => onSpellingTile(id, player.playAnswer)

  useEffect(() => {
    if (!correct || busy || player.playingAnswer) return

    const feedbackDelay = spelling ? 1000 : (presentation?.confirmed_at ? 0 : 420)
    const answerAt = Date.parse(presentation?.confirmed_at ?? presentation?.answer?.at ?? '')
    const elapsed = Number.isFinite(answerAt) ? Math.max(0, Date.now() - answerAt) : 0
    const timer = window.setTimeout(() => onAdvance(attempt), Math.max(0, feedbackDelay - elapsed))
    return () => window.clearTimeout(timer)
  }, [attempt, busy, correct, onAdvance, player.playingAnswer, presentation, spelling])

  useLayoutEffect(() => {
    if (compact) window.scrollTo(0, 0)
  }, [card.id, compact])

  useLayoutEffect(() => {
    const heading = prompt.current
    if (!heading) return

    let width = 0
    const resize = () => {
      width = heading.getBoundingClientRect().width
      if (width > 0) fitPrompt(heading, width)
    }

    const observer = new ResizeObserver(() => {
      if (heading.getBoundingClientRect().width !== width) resize()
    })
    resize()
    observer.observe(heading)
    window.addEventListener('resize', resize)
    document.fonts.addEventListener('loadingdone', resize)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', resize)
      document.fonts.removeEventListener('loadingdone', resize)
    }
  }, [card.id, card.prompt])

  useLayoutEffect(() => {
    const previous = displayedCard.current
    displayedCard.current = card
    if (previous.id === card.id || previousPresentation?.card_id !== previous.id) return

    const answer = previousPresentation.answer
    const spelled = previous.spelling && answer && 'tile_ids' in answer
      && spellingText(previous.spelling, answer.tile_ids) === previous.word.english
    const answered = previousPresentation.confirmed_at || selectedOption(previousPresentation) === previous.answer_id || spelled
    const learned = previousPresentation.action?.type === 'learned'
    if ((!answered && !learned) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const animation = prompt.current?.animate([{ opacity: .18 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' })
    return () => animation?.cancel()
  }, [card, previousPresentation])

  return (
    <section className="study-screen" aria-label="Текущий подход" data-study-method={card.method}>
      <div className="study-row">
        <button
          type="button"
          className={`side-action ${action === 'learned' ? 'learned-action' : 'review-action'}`}
          disabled={busy || presentation?.answer !== undefined}
          onClick={() => onStatus(action)}
        >
          <span aria-hidden="true">{action === 'learned' ? '✓' : '↻'}</span>
          {action === 'learned' ? 'Выучил слово' : 'Учить заново'}
        </button>
        <article className={listening ? 'flashcard flashcard-listening' : 'flashcard'}
          aria-label={listening ? 'Аудирование' : spelling ? 'Составление слова' : card.kind === 'review' ? 'Повторение' : 'Карточка'}>
          {listening ? audioControls : (
            <>
              {card.kind === 'review' && <span className="review-label">Повторение</span>}
              <h1
                ref={prompt}
                className="card-prompt"
                lang={englishPrompt ? 'en' : 'ru'}
                data-phrase={/\S\s+\S/.test(card.prompt)}
                data-answer-correct={(!spelling && correct && !player.playingAnswer) || undefined}
              >
                {card.prompt}
              </h1>
              {spelling && (
                <SpellingAnswer prompt={spelling} placed={placed} text={assembled} correct={correct}
                  busy={answerBusy} onTile={useTile} />
              )}
              {revealed && <p className="revealed-word" lang={englishPrompt ? 'ru' : 'en'}>{englishPrompt ? card.word.russian : card.word.english}</p>}
              {(englishPrompt || revealed) && (
                <>
                  {card.word.ipa && <p className="card-ipa" lang="en">{card.word.ipa}</p>}
                  {audioControls}
                </>
              )}
            </>
          )}
          {feedback && (
            <div key={spellingCorrect ? `spelling-${card.id}` : learnedFeedbackRevision} className="study-feedback" aria-hidden="true">
              <span>✓</span> {feedback}
            </div>
          )}
          <audio ref={player.audio} preload="auto" />
        </article>
        <button type="button" className="side-action hint-action" disabled={busy || revealed || correct} onClick={onReveal}>
          <span aria-hidden="true">◐</span>
          {revealed ? 'Перевод показан' : 'Показать перевод'}
        </button>
      </div>

      {spelling ? (
        <SpellingTiles prompt={spelling} placed={placed} busy={answerBusy} onTile={useTile} />
      ) : (
        <div className="choices" role="group" aria-label="Варианты ответа" lang={englishPrompt ? 'ru' : 'en'}>
          {card.options.map((option) => {
            const rightOption = option.id === card.answer_id
            const state = rightOption && correct ? 'correct'
              : rightOption && (revealed || wrong) ? 'hint'
                : wrong && option.id === firstAnswer ? 'wrong' : 'idle'
            return (
              <button
                key={option.id}
                className={`choice choice-${state}`}
                type="button"
                disabled={answerBusy || correct || (wrong && !rightOption)}
                onClick={() => {
                  if (listening && rightOption) player.cancelAutoplay()
                  onAnswer(option.id, listening ? undefined : player.playAnswer)
                }}
              >
                {option.text}
              </button>
            )
          })}
        </div>
      )}

      <p className="sr-only" role="status">
        {correct && !spelling ? 'Верно.' : wrong ? spelling ? 'Неверно. Верните буквы и попробуйте ещё раз.' : 'Неверно. Выберите подсвеченный правильный вариант.' : ''}
      </p>
      <p className="sr-only" role="status">{feedback ? `${feedback}.` : ''}</p>
      <footer className="study-footer">
        <span>Задание {attempt.history.length} из {cardTotal(attempt)}</span>
        <button type="button" className="pause-button" disabled={busy} onClick={() => {
          player.stop()
          onPause()
        }}>
          <span className="pause-icon" aria-hidden="true" />
          Приостановить
        </button>
      </footer>
    </section>
  )
}
