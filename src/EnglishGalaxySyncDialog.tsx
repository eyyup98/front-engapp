import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError, englishGalaxyStatus, syncEnglishGalaxy } from './api'
import type { GalaxySyncStatus } from './api'

interface Props {
  online: boolean
  onClose: () => void
  onUpdated: () => void
  onSessionExpired: () => void
}

export default function EnglishGalaxySyncDialog({ online, onClose, onUpdated, onSessionExpired }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const submitting = useRef(false)
  const titleId = useId()
  const [result, setResult] = useState<GalaxySyncStatus>({ state: 'idle' })
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const running = result.state === 'running'
  const needsToken = result.state === 'token_required'
  const finished = result.state === 'succeeded' || result.state === 'preview'

  useLayoutEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal()
  }, [])

  useEffect(() => {
    if (!online) return
    const controller = new AbortController()
    void englishGalaxyStatus(controller.signal).then((status) => {
      if (!controller.signal.aborted && status.state === 'running') setResult(status)
    }).catch((failure: unknown) => {
      if (!controller.signal.aborted && failure instanceof ApiError && failure.status === 401) onSessionExpired()
    })
    return () => controller.abort()
  }, [online, onSessionExpired])

  useEffect(() => {
    if (!running || !online) return
    const controller = new AbortController()
    let timer: number
    async function poll() {
      try {
        const status = await englishGalaxyStatus(controller.signal)
        if (controller.signal.aborted) return
        setError('')
        if (status.state === 'running') {
          timer = window.setTimeout(() => void poll(), 900)
          return
        }
        setResult(status)
        if (status.state === 'succeeded') onUpdated()
      } catch (failure) {
        if (controller.signal.aborted) return
        if (failure instanceof ApiError && failure.status === 401) onSessionExpired()
        else {
          setError('Не удалось получить состояние обновления. Проверим ещё раз.')
          timer = window.setTimeout(() => void poll(), 2000)
        }
      }
    }
    timer = window.setTimeout(() => void poll(), 500)
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [running, online, onUpdated, onSessionExpired])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!online || running || submitting.current || finished) return
    const field = event.currentTarget.elements.namedItem('token')
    const token = field instanceof HTMLInputElement ? field.value.trim() : undefined
    if (field instanceof HTMLInputElement) field.value = ''
    submitting.current = true
    setSending(true)
    setError('')
    try {
      const status = await syncEnglishGalaxy(token)
      setResult(status)
      if (status.state === 'succeeded') onUpdated()
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onSessionExpired()
      else if (failure instanceof ApiError && failure.status === 409) setError('Словарь уже обновляется.')
      else if (failure instanceof ApiError && failure.status === 422) setError('Введите актуальный токен English Galaxy.')
      else setError('Не удалось запустить обновление словаря.')
    } finally {
      submitting.current = false
      setSending(false)
    }
  }

  const busy = sending || running
  const canClose = !busy || Boolean(error) || !online

  return (
    <dialog
      ref={dialog}
      className="personal-word-dialog galaxy-sync-dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(event) => { if (!canClose) event.preventDefault() }}
    >
      <form className="personal-word-form galaxy-sync-form" onSubmit={(event) => void submit(event)}>
        <h2 id={titleId}>Обновить словарь English Galaxy?</h2>
        {busy && <p role="status">Обновляем словарь…</p>}
        {needsToken && !busy && (
          <label>
            Токен English Galaxy
            <input name="token" type="password" autoComplete="off" spellCheck={false} required maxLength={8192} />
          </label>
        )}
        {result.state === 'succeeded' && (
          <div role="status">
            <p>Добавлено слов — {result.added}. Скачано дорожек — {result.downloaded_tracks}.</p>
            {result.downloaded_images !== undefined && (
              <p>Иллюстрации. Скачано — {result.downloaded_images}, переиспользовано — {result.reused_images},
                недоступно — {result.unavailable_images}, без ссылки — {result.missing_images}.</p>
            )}
          </div>
        )}
        {result.state === 'preview' && (
          <>
            <p role="status">Предпросмотр сохранён. Уровни найдены для {result.matched} из {result.total} карточек.</p>
            {result.missing_level_ids.length > 0 && (
              <details>
                <summary>ID без уровня ({result.missing_level_ids.length})</summary>
                <p>{result.missing_level_ids.join(', ')}</p>
              </details>
            )}
          </>
        )}
        {!online && <p role="status">Подключитесь к сети, чтобы обновить словарь.</p>}
        {error && <p className="inline-error" role="alert">{error}</p>}
        {!busy && 'message' in result && result.message && <p className="inline-error" role="alert">{result.message}</p>}
        <div className="personal-word-dialog-actions">
          <button type="button" className="secondary-button" disabled={!canClose} onClick={() => dialog.current?.close()}>
            {finished || running ? 'Закрыть' : 'Отмена'}
          </button>
          {!finished && !running && (
            <button type="submit" className="primary-button" disabled={sending || !online}>
              {needsToken ? 'Продолжить' : result.state === 'failed' ? 'Повторить' : 'Обновить'}
            </button>
          )}
        </div>
      </form>
    </dialog>
  )
}
