import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { readRecording } from './offline'
import { cardTotal } from './study'
import type { Attempt, Recording, Word, WordAction } from './study'

const accents: Record<string, { label: string; name: string }> = {
  'en-GB': { label: 'UK', name: 'британское произношение' },
  'en-US': { label: 'US', name: 'американское произношение' },
  unknown: { label: 'Аудио', name: 'произношение' },
}

interface LocalRecording {
  variant: string
  label: string
  name: string
  src: string
  credit: Recording
}

function Pronunciation({ word }: { word: Word }) {
  const [recordings, setRecordings] = useState<LocalRecording[]>([])
  const [preferred, setPreferred] = useState('en-GB')
  const [playbackError, setPlaybackError] = useState(false)
  const audio = useRef<HTMLAudioElement>(null)

  useEffect(() => {
    let active = true
    const localUrls: string[] = []
    const entries = Object.entries(word.audio ?? {}).sort(([first], [second]) => first.localeCompare(second, 'en', { numeric: true }))
    void Promise.all(entries.map(async ([variant, credit]) => {
      const blob = await readRecording(credit.url).catch(() => undefined)
      if (!active || !blob) return null
      const src = URL.createObjectURL(blob)
      localUrls.push(src)
      const [prefix, number] = variant.split(/-(?=\d)/, 2)
      const { name, label } = accents[prefix] ?? accents.unknown
      return { variant, label: number ? `${label} ${number}` : label, name, src, credit }
    })).then((tracks) => {
      if (active) setRecordings(tracks.filter((track) => track !== null))
    })
    return () => {
      active = false
      localUrls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [word.audio])

  const track = recordings.find((item) => item.variant === preferred) ?? recordings[0]
  if (!track) return null

  function play(recording: LocalRecording) {
    const player = audio.current
    if (!player) return
    setPlaybackError(false)
    if (player.getAttribute('src') === recording.src) player.currentTime = 0
    else player.src = recording.src
    void player.play().catch(() => setPlaybackError(true))
  }

  return (
    <div className="pronunciation">
      <div className="audio-controls">
        <button
          className="speaker-button"
          type="button"
          aria-label={`Воспроизвести ${track.name}`}
          onClick={() => play(track)}
        >
          <span className="speaker-icon" aria-hidden="true" />
        </button>
        {recordings.length > 1 && (
          <div className="accent-selector" role="group" aria-label="Выбрать английское произношение">
            {recordings.map(({ variant, label }) => (
              <button key={variant} type="button" aria-pressed={variant === track.variant} onClick={() => setPreferred(variant)}>
                {label}
              </button>
            ))}
          </div>
        )}
        <details className="audio-credit">
          <summary aria-label="Источник аудиозаписи">i</summary>
          <div className="audio-credit-body">
            <a href={track.credit.source} target="_blank" rel="noreferrer">{track.credit.attribution || 'Источник'}</a>
            {track.credit.license && (track.credit.license_url ? (
              <> · <a href={track.credit.license_url} target="_blank" rel="noreferrer">{track.credit.license}</a></>
            ) : ` · ${track.credit.license}`)}
          </div>
        </details>
      </div>
      <audio ref={audio} preload="none" />
      {playbackError && <p className="audio-error" role="status">Не удалось воспроизвести запись.</p>}
    </div>
  )
}

interface Props {
  attempt: Attempt
  busy: boolean
  learnedFeedbackRevision: number | null
  onAnswer: (id: number) => void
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

export default function StudyCard({ attempt, busy, learnedFeedbackRevision, onAnswer, onReveal, onStatus, onPause }: Props) {
  const card = attempt.packet.cards[attempt.index]
  const prompt = useRef<HTMLHeadingElement>(null)
  const displayedCard = useRef(card)
  const presentation = attempt.history.at(-1)
  const previousPresentation = attempt.history.at(-2)
  const revealed = Boolean(presentation?.revealed_at)
  const firstAnswer = presentation?.answer?.option_id
  const correct = firstAnswer === card.answer_id
  const wrong = firstAnswer !== undefined && !correct
  const englishPrompt = card.direction === 'en_ru'
  const action = card.kind === 'learning' ? 'learned' : 'relearn'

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

    const answered = previousPresentation.confirmed_at || previousPresentation.answer?.option_id === previous.answer_id
    const learned = previousPresentation.action?.type === 'learned'
    if ((!answered && !learned) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const animation = prompt.current?.animate([{ opacity: .18 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' })
    return () => animation?.cancel()
  }, [card, previousPresentation])

  return (
    <section className="study-screen" aria-label="Текущий подход">
      <div className="study-row">
        <button
          type="button"
          className={`side-action ${action === 'learned' ? 'learned-action' : 'review-action'}`}
          disabled={busy || firstAnswer !== undefined}
          onClick={() => onStatus(action)}
        >
          <span aria-hidden="true">{action === 'learned' ? '✓' : '↻'}</span>
          {action === 'learned' ? 'Выучил слово' : 'Учить заново'}
        </button>
        <article className="flashcard" aria-label={card.kind === 'review' ? 'Повторение' : 'Карточка'}>
          {card.kind === 'review' && <span className="review-label">Повторение</span>}
          <h1
            ref={prompt}
            className="card-prompt"
            lang={englishPrompt ? 'en' : 'ru'}
            data-phrase={/\S\s+\S/.test(card.prompt)}
            data-answer-correct={correct || undefined}
          >
            {card.prompt}
          </h1>
          {revealed && <p className="revealed-word" lang={englishPrompt ? 'ru' : 'en'}>{englishPrompt ? card.word.russian : card.word.english}</p>}
          {(englishPrompt || revealed) && (
            <>
              {card.word.ipa && <p className="card-ipa" lang="en">{card.word.ipa}</p>}
              <Pronunciation key={card.id} word={card.word} />
            </>
          )}
          {learnedFeedbackRevision !== null && (
            <div key={learnedFeedbackRevision} className="learned-feedback" aria-hidden="true">
              <span>✓</span> Слово выучено
            </div>
          )}
        </article>
        <button type="button" className="side-action hint-action" disabled={busy || revealed || correct} onClick={onReveal}>
          <span aria-hidden="true">◐</span>
          {revealed ? 'Перевод показан' : 'Показать перевод'}
        </button>
      </div>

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

      <p className="sr-only" role="status">
        {correct ? 'Верно.' : wrong ? 'Неверно. Выберите подсвеченный правильный вариант.' : ''}
      </p>
      <p className="sr-only" role="status">{learnedFeedbackRevision !== null ? 'Слово выучено.' : ''}</p>
      <footer className="study-footer">
        <span>Карточка {attempt.history.length} из {cardTotal(attempt)}</span>
        <button type="button" className="pause-button" disabled={busy} onClick={onPause}>
          <span className="pause-icon" aria-hidden="true" />
          Приостановить
        </button>
      </footer>
    </section>
  )
}
