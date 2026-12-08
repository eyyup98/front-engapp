import { useLayoutEffect, useRef } from 'react'
import Pronunciation from './Pronunciation'
import { SpellingAnswer, SpellingTiles } from './SpellingBoard'
import { cardTotal, selectedOption, spellingSelection, spellingText } from './study'
import type { Attempt, WordAction } from './study'

interface Props {
  attempt: Attempt
  busy: boolean
  learnedFeedbackRevision: number | null
  onAnswer: (id: number) => void
  onSpellingTile: (id: number) => void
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

export default function StudyCard({ attempt, busy, learnedFeedbackRevision, onAnswer, onSpellingTile, onAccent, onReveal, onStatus, onPause }: Props) {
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
  const correct = spelling ? assembled === card.word.english : firstAnswer === card.answer_id
  const wrong = spelling ? assembled !== null && !correct : firstAnswer !== undefined && !correct
  const spellingCorrect = spelling && correct
  const feedback = spellingCorrect ? 'Слово составлено верно' : learnedFeedbackRevision !== null ? 'Слово выучено' : null
  const englishPrompt = card.direction === 'en_ru'
  const action = card.kind === 'learning' ? 'learned' : 'relearn'
  const preferred = attempt.accent ?? attempt.packet.accent ?? 'en-GB'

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
          {listening ? (
            <Pronunciation key={card.id} word={card.word} preferred={preferred} onAccent={onAccent} autoPlay />
          ) : (
            <>
              {card.kind === 'review' && <span className="review-label">Повторение</span>}
              <h1
                ref={prompt}
                className="card-prompt"
                lang={englishPrompt ? 'en' : 'ru'}
                data-phrase={/\S\s+\S/.test(card.prompt)}
                data-answer-correct={(!spelling && correct) || undefined}
              >
                {card.prompt}
              </h1>
              {spelling && (
                <SpellingAnswer prompt={spelling} placed={placed} text={assembled} correct={correct}
                  busy={busy} onTile={onSpellingTile} />
              )}
              {revealed && <p className="revealed-word" lang={englishPrompt ? 'ru' : 'en'}>{englishPrompt ? card.word.russian : card.word.english}</p>}
              {(englishPrompt || revealed) && (
                <>
                  {card.word.ipa && <p className="card-ipa" lang="en">{card.word.ipa}</p>}
                  <Pronunciation key={card.id} word={card.word} preferred={preferred} onAccent={onAccent} />
                </>
              )}
            </>
          )}
          {feedback && (
            <div key={spellingCorrect ? `spelling-${card.id}` : learnedFeedbackRevision} className="study-feedback" aria-hidden="true">
              <span>✓</span> {feedback}
            </div>
          )}
        </article>
        <button type="button" className="side-action hint-action" disabled={busy || revealed || correct} onClick={onReveal}>
          <span aria-hidden="true">◐</span>
          {revealed ? 'Перевод показан' : 'Показать перевод'}
        </button>
      </div>

      {spelling ? (
        <SpellingTiles prompt={spelling} placed={placed} busy={busy} onTile={onSpellingTile} />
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
                disabled={busy || correct || (wrong && !rightOption)}
                onClick={() => onAnswer(option.id)}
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
        <button type="button" className="pause-button" disabled={busy} onClick={onPause}>
          <span className="pause-icon" aria-hidden="true" />
          Приостановить
        </button>
      </footer>
    </section>
  )
}
