import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError, saveStudySettings } from './api'
import { studyMethods } from './study'
import type { StudyMethod, StudySettings } from './study'

const methodLabels: Record<StudyMethod, string> = {
  ru_card: 'Русская карточка',
  en_card: 'Английская карточка',
  listening: 'Аудирование',
  spelling: 'Составление слова',
}

interface Props {
  settings: StudySettings
  online: boolean
  onClose: () => void
  onSaved: (settings: StudySettings) => void
  onSessionExpired: () => void
}

export default function StudySettingsDialog({ settings, online, onClose, onSaved, onSessionExpired }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const submitting = useRef(false)
  const title = useId()
  const [draft, setDraft] = useState(settings)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useLayoutEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal()
  }, [])

  function toggle(method: StudyMethod) {
    setDraft((current) => {
      const enabled = new Set(current.methods)
      if (!enabled.delete(method)) enabled.add(method)
      return { ...current, methods: studyMethods.filter((value) => enabled.has(value)) }
    })
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!online || submitting.current) return
    submitting.current = true
    setBusy(true)
    setError('')
    try {
      const result = await saveStudySettings(draft)
      onSaved(result.study_settings)
      dialog.current?.close()
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onSessionExpired()
      else setError('Не удалось сохранить настройки. Повторите попытку.')
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      className="personal-word-dialog"
      aria-labelledby={title}
      onClose={onClose}
      onCancel={(event) => { if (busy) event.preventDefault() }}
    >
      <form className="personal-word-form study-settings-form" onSubmit={(event) => void submit(event)}>
        <h2 id={title}>Настройки обучения</h2>
        <fieldset disabled={busy} aria-label="Способы обучения">
          {studyMethods.map((method) => (
            <label className="study-method-switch" key={method}>
              <span>{methodLabels[method]}</span>
              <input type="checkbox" role="switch" checked={draft.methods.includes(method)} onChange={() => toggle(method)} />
            </label>
          ))}
        </fieldset>
        <div className="study-settings-accent">
          <span>Произношение</span>
          <div className="segmented" role="group" aria-label="Английское произношение">
            {(['en-GB', 'en-US'] as const).map((accent) => (
              <button key={accent} type="button" aria-pressed={accent === draft.accent} disabled={busy}
                onClick={() => setDraft((value) => ({ ...value, accent }))}>
                {accent === 'en-GB' ? 'UK' : 'US'}
              </button>
            ))}
          </div>
        </div>
        {!draft.methods.length && <p role="status">Чтобы начать подход, включите хотя бы один способ.</p>}
        {!online && <p role="status">Для сохранения настроек нужно подключение к сети.</p>}
        {error && <p className="inline-error" role="alert">{error}</p>}
        <div className="personal-word-dialog-actions">
          <button type="button" className="secondary-button" disabled={busy} onClick={() => dialog.current?.close()}>Отмена</button>
          <button type="submit" className="primary-button" disabled={busy || !online}>{busy ? 'Сохраняем…' : 'Сохранить'}</button>
        </div>
      </form>
    </dialog>
  )
}
