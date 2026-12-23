import { Fragment, useEffect, useLayoutEffect, useRef } from 'react'
import Pronunciation from './Pronunciation'
import { usePronunciation } from './usePronunciation'
import type { PlayAnswer } from './usePronunciation'
import { useSpellingInteraction } from './useSpellingInteraction'
import { SpellingAnswer, SpellingTiles } from './SpellingBoard'
import StudyIllustration from './StudyIllustration'
import { cardTotal, hasAcceptedAnswer, selectedOption, spellingSelection, spellingText } from './study'
import type { Attempt, WordAction } from './study'
import { useCompactLayout } from './viewport'

interface Props {
  attempt: Attempt
  busy: boolean
  learnedFeedbackRevision: number | null
  onAnswer: (id: number, play: PlayAnswer) => void
  onSpellingTile: (id: number, play: PlayAnswer, target?: number) => void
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
  const flashcard = useRef<HTMLElement>(null)
  const displayedCard = useRef(card)
  const successShownAt = useRef(0)
  const presentation = attempt.history.at(-1)
  const previousPresentation = attempt.history.at(-2)
  const revealed = Boolean(presentation?.revealed_at)
  const firstAnswer = selectedOption(presentation)
  const listening = card.method === 'listening'
  const spelling = card.spelling
  const reviewing = card.kind === 'review'
  const cardLabel = listening ? 'Аудирование' : spelling ? 'Составление слова' : 'Карточка'
  const placed = spelling ? spellingSelection(spelling, attempt.spellingSlots) : []
  const assembled = spelling ? spellingText(spelling, placed) : null
  const correct = hasAcceptedAnswer(attempt)
  const wrong = !correct && (spelling ? assembled !== null : firstAnswer !== undefined && firstAnswer !== card.answer_id)
  const answerFeedback = spelling ? 'Слово составлено верно' : 'Верно'
  const feedback = correct ? answerFeedback
    : wrong ? 'Неверно'
      : learnedFeedbackRevision === attempt.revision ? 'Слово выучено' : null
  const feedbackKey = wrong ? `error-${card.id}-${firstAnswer ?? placed.join(',')}`
    : correct ? `answer-${card.id}` : learnedFeedbackRevision
  const englishPrompt = listening || card.direction === 'en_ru'
  const promptText = listening ? card.word.english : card.prompt
  const showPrompt = !listening || revealed
  const showPronunciation = englishPrompt || revealed
  const translation = revealed && (
    <p className="revealed-word" data-hint={Boolean(spelling && !correct) || undefined} lang={englishPrompt ? 'ru' : 'en'}>
      {englishPrompt ? card.word.russian : card.word.english}
    </p>
  )
  const statusLocked = busy || presentation?.answer !== undefined
  const preferred = attempt.accent ?? attempt.packet.accent ?? 'en-GB'
  const player = usePronunciation(card, preferred, listening && !correct)
  const answerBusy = busy || !player.ready
  const audioControls = <Pronunciation player={player} listening={listening} disabled={busy || correct} onAccent={onAccent} />
  const spellingBusy = answerBusy || correct
  const spellingInteraction = useSpellingInteraction(card.id, !spelling || spellingBusy,
    (id, target) => onSpellingTile(id, player.playAnswer, target))

  useLayoutEffect(() => {
    if (correct) successShownAt.current = performance.now()
  }, [card.id, correct])

  useEffect(() => {
    if (!correct || busy || player.playingAnswer) return

    const feedbackDelay = spelling ? 1000 : 500
    const elapsed = performance.now() - successShownAt.current
    const timer = window.setTimeout(() => onAdvance(attempt), Math.max(0, feedbackDelay - elapsed))
    return () => window.clearTimeout(timer)
  }, [attempt, busy, correct, onAdvance, player.playingAnswer, spelling])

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
  }, [card.id, promptText, showPrompt])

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
        <div className="study-status-actions" role="group" aria-label="Статус слова">
          <button type="button" className="side-action learned-action"
            disabled={statusLocked || card.kind !== 'learning'} onClick={() => onStatus('learned')}>
            <span aria-hidden="true">✓</span>
            Выучил слово
          </button>
          <button type="button" className="side-action"
            disabled={statusLocked || card.kind !== 'review'} onClick={() => onStatus('relearn')}>
            <span aria-hidden="true">↻</span>
            Учить заново
          </button>
        </div>
        <article ref={flashcard} className={listening ? 'flashcard flashcard-listening' : 'flashcard'}
          data-kind={card.kind}
          data-revealed={revealed || undefined}
          data-answer-error={wrong || undefined}
          aria-label={reviewing ? `${cardLabel} · повторение` : cardLabel}>
          {!listening && card.word.image_url && (
            <StudyIllustration key={card.id} url={card.word.image_url} card={flashcard} compact={compact} />
          )}
          {reviewing && <span className="review-label" aria-hidden="true">Повторение</span>}
          {feedback && (
            <Fragment key={feedbackKey}>
              <span className="study-feedback-glow" aria-hidden="true" />
              <div className="study-feedback" aria-hidden="true"><span>{wrong ? '×' : '✓'}</span> {feedback}</div>
            </Fragment>
          )}
          {showPrompt && (
            <>
              <h1
                ref={prompt}
                className="card-prompt"
                lang={englishPrompt ? 'en' : 'ru'}
                data-phrase={/\S\s+\S/.test(promptText)}
                data-answer-correct={(!spelling && correct && !player.playingAnswer) || undefined}
              >
                {promptText}
              </h1>
              {spelling && (
                <SpellingAnswer prompt={spelling} placed={placed} text={assembled} correct={correct}
                  busy={spellingBusy} interaction={spellingInteraction} />
              )}
              {!listening && translation}
              {showPronunciation && card.word.ipa && <p className="card-ipa" lang="en">{card.word.ipa}</p>}
              {listening && translation}
            </>
          )}
          {showPronunciation && audioControls}
          <audio ref={player.audio} preload="auto" />
        </article>
        <button type="button" className="side-action hint-action" disabled={busy || revealed || correct} onClick={onReveal}>
          <span aria-hidden="true">◐</span>
          {revealed ? 'Перевод показан' : 'Показать перевод'}
        </button>
      </div>

      {spelling ? (
        <SpellingTiles prompt={spelling} placed={placed} busy={spellingBusy} interaction={spellingInteraction} />
      ) : (
        <div className="choices" key={card.id} role="group" aria-label="Варианты ответа" lang={englishPrompt ? 'ru' : 'en'}>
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
                onClick={() => onAnswer(option.id, player.playAnswer)}
              >
                {option.text}
              </button>
            )
          })}
        </div>
      )}

      <p className="sr-only" role="status">
        {wrong ? spelling ? 'Неверно. Переставьте буквы и попробуйте ещё раз.' : 'Неверно. Выберите подсвеченный правильный вариант.'
          : feedback ? `${feedback}.` : ''}
      </p>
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
