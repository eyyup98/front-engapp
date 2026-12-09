import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { readRecording } from './offline'
import type { Card, Word } from './study'

const recordingLoadTimeout = 2000
const playbackStallTimeout = 5000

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

export type PlayAnswer = () => (() => void) | undefined

function playbackMessage(failure: unknown) {
  return failure instanceof DOMException && failure.name === 'NotAllowedError'
    ? 'Нажмите на значок, чтобы включить запись.' : 'Не удалось воспроизвести запись.'
}

function playFromStart(player: HTMLAudioElement, onFailure: (failure: unknown) => void) {
  try {
    if (player.currentTime !== 0) player.currentTime = 0
    void player.play().catch(onFailure)
  } catch (failure) {
    onFailure(failure)
  }
}

export function usePronunciation(card: Card, preferred: string, autoPlay: boolean) {
  const source = card.word.audio
  const [loaded, setLoaded] = useState<{ source: Word['audio']; recordings: LocalRecording[] } | null>(null)
  const [playbackError, setPlaybackError] = useState<{ card: Card; message: string } | null>(null)
  const [answerCard, setAnswerCard] = useState<Card | null>(null)
  const audio = useRef<HTMLAudioElement>(null)
  const replayRequest = useRef<symbol | null>(null)
  const stopAnswer = useRef<(() => void) | null>(null)

  useEffect(() => {
    const entries = Object.entries(source ?? {}).sort(([first], [second]) => first.localeCompare(second, 'en', { numeric: true }))
    if (entries.length === 0) return

    let active = true
    let settled = false
    const tracks: (LocalRecording | undefined)[] = new Array(entries.length)
    const settle = () => {
      if (!active || settled) return
      settled = true
      window.clearTimeout(timeout)
      setLoaded({ source, recordings: tracks.filter((track) => track !== undefined) })
    }
    const timeout = window.setTimeout(settle, recordingLoadTimeout)

    void Promise.all(entries.map(async ([variant, { url }], index) => {
      const blob = await readRecording(url).catch(() => undefined)
      if (!active || settled || !blob?.size) return
      const src = URL.createObjectURL(blob)
      const [prefix, number] = variant.split(/-(?=\d)/, 2)
      const { name, label } = accents[prefix] ?? accents.unknown
      tracks[index] = { variant, label: number ? label + ' ' + number : label, name, src }
    })).then(settle, settle)

    return () => {
      active = false
      window.clearTimeout(timeout)
      tracks.forEach((track) => { if (track) URL.revokeObjectURL(track.src) })
    }
  }, [source])

  const recordings = !source || Object.keys(source).length === 0 ? []
    : loaded?.source === source ? loaded.recordings : null
  const accent = preferred.split(/-(?=\d)/, 1)[0]
  const track = recordings?.find((item) => item.variant === preferred)
    ?? recordings?.find((item) => item.variant.split(/-(?=\d)/, 1)[0] === accent)
    ?? recordings?.[0]

  const stop = useCallback((player = audio.current) => {
    replayRequest.current = null
    if (stopAnswer.current) stopAnswer.current()
    else player?.pause()
  }, [])

  useLayoutEffect(() => {
    const player = audio.current
    return () => stop(player)
  }, [card, track?.src, stop])

  const replay = useCallback(() => {
    const player = audio.current
    if (!player || !track || stopAnswer.current) return
    const request = Symbol()
    replayRequest.current = request
    setPlaybackError(null)
    playFromStart(player, (failure) => {
      if (replayRequest.current === request) setPlaybackError({ card, message: playbackMessage(failure) })
    })
  }, [card, track])

  useEffect(() => {
    if (autoPlay) replay()
  }, [autoPlay, replay])

  function playAnswer() {
    const player = audio.current
    if (!player || !track || stopAnswer.current) return

    replayRequest.current = null
    setPlaybackError(null)
    setAnswerCard(card)
    let timeout = 0
    let position = 0

    const finish = () => {
      if (stopAnswer.current !== cancel) return
      stopAnswer.current = null
      window.clearTimeout(timeout)
      player.removeEventListener('ended', onEnded)
      player.removeEventListener('error', cancel)
      player.removeEventListener('timeupdate', onProgress)
      setAnswerCard(null)
    }
    const cancel = () => {
      if (stopAnswer.current !== cancel) return
      player.pause()
      finish()
    }
    const onEnded = () => { if (player.ended) finish() }
    const resetTimeout = () => {
      window.clearTimeout(timeout)
      timeout = window.setTimeout(cancel, playbackStallTimeout)
    }
    const onProgress = () => {
      if (player.currentTime === position) return
      position = player.currentTime
      resetTimeout()
    }

    stopAnswer.current = cancel
    player.addEventListener('ended', onEnded)
    player.addEventListener('error', cancel)
    player.addEventListener('timeupdate', onProgress)
    resetTimeout()
    playFromStart(player, cancel)
    return cancel
  }

  return {
    audio, track, recordings, replay, playAnswer, stop,
    playingAnswer: answerCard === card,
    ready: recordings !== null,
    message: playbackError?.card === card ? playbackError.message : '',
  }
}
