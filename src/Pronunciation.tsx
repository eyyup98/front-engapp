import { useEffect, useRef, useState } from 'react'
import { readRecording } from './offline'
import type { Word } from './study'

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
}

interface Props {
  word: Word
  preferred: string
  onAccent: (accent: string) => void
  autoPlay?: boolean
}

function playbackMessage(failure: unknown) {
  return failure instanceof DOMException && failure.name === 'NotAllowedError'
    ? 'Нажмите на значок, чтобы включить запись.' : 'Не удалось воспроизвести запись.'
}

export default function Pronunciation({ word, preferred, onAccent, autoPlay = false }: Props) {
  const [recordings, setRecordings] = useState<LocalRecording[] | null>(null)
  const [playbackError, setPlaybackError] = useState('')
  const audio = useRef<HTMLAudioElement>(null)

  useEffect(() => {
    let active = true
    const localUrls: string[] = []
    const entries = Object.entries(word.audio ?? {}).sort(([first], [second]) => first.localeCompare(second, 'en', { numeric: true }))
    void Promise.all(entries.map(async ([variant, { url }]) => {
      const blob = await readRecording(url).catch(() => undefined)
      if (!active || !blob?.size) return null
      const src = URL.createObjectURL(blob)
      localUrls.push(src)
      const [prefix, number] = variant.split(/-(?=\d)/, 2)
      const { name, label } = accents[prefix] ?? accents.unknown
      return { variant, label: number ? label + ' ' + number : label, name, src }
    })).then((tracks) => {
      if (active) setRecordings(tracks.filter((track) => track !== null))
    })
    return () => {
      active = false
      localUrls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [word.audio])

  const accent = preferred.split(/-(?=\d)/, 1)[0]
  const track = recordings?.find((item) => item.variant === preferred)
    ?? recordings?.find((item) => item.variant.split(/-(?=\d)/, 1)[0] === accent)
    ?? recordings?.[0]

  useEffect(() => {
    const player = audio.current
    if (!autoPlay || !track || !player) return
    let active = true
    void player.play().catch((failure: unknown) => {
      if (active) setPlaybackError(playbackMessage(failure))
    })
    return () => {
      active = false
      player.pause()
    }
  }, [autoPlay, track])

  if (!track && !autoPlay) return null

  function replay() {
    const player = audio.current
    if (!player || !track) return
    setPlaybackError('')
    player.currentTime = 0
    void player.play().catch((failure: unknown) => setPlaybackError(playbackMessage(failure)))
  }

  return (
    <div className="pronunciation">
      <div className="audio-controls">
        <button
          className="speaker-button"
          type="button"
          aria-label={track ? 'Воспроизвести ' + track.name : 'Воспроизвести запись'}
          disabled={!track}
          onClick={replay}
        >
          <span className="speaker-icon" aria-hidden="true" />
        </button>
        {!autoPlay && recordings && recordings.length > 1 && (
          <div className="accent-selector" role="group" aria-label="Выбрать английское произношение">
            {recordings.map(({ variant, label }) => (
              <button key={variant} type="button" aria-pressed={variant === track?.variant} onClick={() => onAccent(variant)}>
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      <audio ref={audio} src={track?.src} preload="none" />
      {playbackError && <p className="audio-error" role="status">{playbackError}</p>}
      {!track && recordings && <p className="audio-error" role="status">Запись недоступна на устройстве.</p>}
    </div>
  )
}
