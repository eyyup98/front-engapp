import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { readRecording } from './offline'
import type { Card, Word } from './study'

const recordingLoadTimeout = 2000
const playbackStallTimeout = 5000
const listeningDelay = 500

const accents: Record<string, { label: string; name: string }> = {
  'en-GB': { label: 'UK', name: 'британское произношение' },
  'en-US': { label: 'US', name: 'американское произношение' },
  unknown: { label: 'Аудио', name: 'произношение' },
}

interface LocalRecording {
  variant: string
  label: string
  name: string
  blob: Blob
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
  const [playback, setPlayback] = useState<{ card: Card; answer: boolean } | null>(null)
  const [playingCard, setPlayingCard] = useState<Card | null>(null)
  const audio = useRef<HTMLAudioElement>(null)
  const prepared = useRef<{ track: LocalRecording; url: string } | null>(null)
  const cancelPlayback = useRef<(() => void) | null>(null)
  const lastPlaybackStoppedAt = useRef(0)
  const listeningTask = useRef<{ shownAt: number; pending: boolean; timer: number } | null>(null)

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
      const [prefix, number] = variant.split(/-(?=\d)/, 2)
      const { name, label } = accents[prefix] ?? accents.unknown
      tracks[index] = { variant, label: number ? label + ' ' + number : label, name, blob }
    })).then(settle, settle)

    return () => {
      active = false
      window.clearTimeout(timeout)
    }
  }, [source])

  const recordings = !source || Object.keys(source).length === 0 ? []
    : loaded?.source === source ? loaded.recordings : null
  const accent = preferred.split(/-(?=\d)/, 1)[0]
  const track = recordings?.find((item) => item.variant === preferred)
    ?? recordings?.find((item) => item.variant.split(/-(?=\d)/, 1)[0] === accent)
    ?? recordings?.[0]

  const prepareRecording = useCallback((player: HTMLAudioElement, recording?: LocalRecording) => {
    const previous = prepared.current
    if (previous?.track === recording) return

    if (recording) {
      const url = URL.createObjectURL(recording.blob)
      prepared.current = { track: recording, url }
      player.src = url
    } else {
      prepared.current = null
      player.removeAttribute('src')
      player.load()
    }
    if (previous) URL.revokeObjectURL(previous.url)
  }, [])

  const cancelAutoplay = useCallback(() => {
    const task = listeningTask.current
    if (!task) return
    task.pending = false
    window.clearTimeout(task.timer)
  }, [])

  const stop = useCallback(() => {
    cancelAutoplay()
    cancelPlayback.current?.()
  }, [cancelAutoplay])

  useLayoutEffect(() => {
    const player = audio.current
    return () => {
      stop()
      if (player) prepareRecording(player)
    }
  }, [prepareRecording, stop])

  useLayoutEffect(() => {
    const listening = card.method === 'listening'
    listeningTask.current = listening ? { shownAt: performance.now(), pending: true, timer: 0 } : null
    if (!listening) cancelPlayback.current?.()
    return cancelAutoplay
  }, [card, cancelAutoplay])

  useLayoutEffect(() => {
    const player = audio.current
    // Keep the previous source while it plays into a new listening card.
    if (player && !cancelPlayback.current) prepareRecording(player, track)
  }, [playback, prepareRecording, track])

  const play = useCallback((answer: boolean) => {
    const player = audio.current
    if (!player || !track) return

    cancelAutoplay()
    cancelPlayback.current?.()
    prepareRecording(player, track)
    setPlaybackError(null)
    setPlayback({ card, answer })
    const listeners = new AbortController()
    const options = { signal: listeners.signal }
    let timeout = 0
    let position = 0

    const finish = () => {
      if (cancelPlayback.current !== cancel) return
      cancelPlayback.current = null
      lastPlaybackStoppedAt.current = performance.now()
      window.clearTimeout(timeout)
      listeners.abort()
      setPlayingCard(null)
      setPlayback(null)
    }
    const cancel = () => {
      if (cancelPlayback.current !== cancel) return
      finish()
      player.pause()
    }
    const fail = (failure: unknown) => {
      if (cancelPlayback.current !== cancel) return
      cancel()
      if (!answer) setPlaybackError({ card, message: playbackMessage(failure) })
    }
    const resetTimeout = () => {
      window.clearTimeout(timeout)
      timeout = window.setTimeout(cancel, playbackStallTimeout)
    }

    cancelPlayback.current = cancel
    player.addEventListener('playing', () => { if (!player.paused) setPlayingCard(card) }, options)
    player.addEventListener('waiting', () => setPlayingCard(null), options)
    player.addEventListener('stalled', () => setPlayingCard(null), options)
    player.addEventListener('pause', () => { if (player.paused && !player.ended) finish() }, options)
    player.addEventListener('ended', () => { if (player.ended) finish() }, options)
    player.addEventListener('error', () => { if (player.error) fail(player.error) }, options)
    player.addEventListener('timeupdate', () => {
      if (player.currentTime === position) return
      position = player.currentTime
      resetTimeout()
    }, options)
    resetTimeout()
    playFromStart(player, fail)
    return cancel
  }, [card, track, cancelAutoplay, prepareRecording])

  useEffect(() => {
    const task = listeningTask.current
    if (!autoPlay || !track || !task?.pending || playback) return

    const startAt = Math.max(task.shownAt, lastPlaybackStoppedAt.current) + listeningDelay
    const timer = window.setTimeout(() => {
      if (listeningTask.current === task && task.pending && !cancelPlayback.current) play(false)
    }, Math.max(0, Math.ceil(startAt - performance.now())))
    task.timer = timer
    return () => window.clearTimeout(timer)
  }, [autoPlay, play, playback, track])

  return {
    audio, track, recordings, cancelAutoplay, stop,
    replay: () => play(false),
    playAnswer: () => play(true),
    playing: playingCard === card,
    playingAnswer: playback?.card === card && playback.answer,
    ready: recordings !== null,
    message: playbackError?.card === card ? playbackError.message : '',
  }
}
