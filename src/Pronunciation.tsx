import type { usePronunciation } from './usePronunciation'

interface Props {
  player: ReturnType<typeof usePronunciation>
  listening: boolean
  disabled: boolean
  onAccent: (accent: string) => void
}

export default function Pronunciation({ player, listening, disabled, onAccent }: Props) {
  const { track, recordings, replay, message, playing } = player
  if (!track && !listening) return null

  return (
    <div className="pronunciation">
      <div className="audio-controls">
        <button
          className="speaker-button"
          type="button"
          aria-label={track ? 'Воспроизвести ' + track.name : 'Воспроизвести запись'}
          disabled={disabled || !track}
          data-playing={(listening && playing) || undefined}
          onClick={replay}
        >
          <span className="speaker-icon" aria-hidden="true" />
        </button>
        {!listening && recordings && recordings.length > 1 && (
          <div className="accent-selector" role="group" aria-label="Выбрать английское произношение">
            {recordings.map(({ variant, label }) => (
              <button key={variant} type="button" aria-pressed={variant === track?.variant} disabled={disabled} onClick={() => onAccent(variant)}>
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      {message && <p className="audio-error" role="status">{message}</p>}
      {!track && recordings && <p className="audio-error" role="status">Запись недоступна на устройстве.</p>}
    </div>
  )
}
