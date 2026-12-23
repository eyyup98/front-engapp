import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError, saveStudySettings } from './api'
import { studyMethods } from './study'
import type { StudyMethod, StudySettings, TasksPerWord } from './study'

const methodLabels: Record<StudyMethod, string> = {
  ru_card: 'Русская карточка',
  en_card: 'Английская карточка',
  listening: 'Аудирование',
  spelling: 'Составление слова',
}

const taskOptions: Record<TasksPerWord, { label: string; description: string }> = {
  all: { label: 'Все виды', description: 'По одному заданию каждого включённого вида' },
  one: { label: 'Одно упражнение', description: 'Каждое слово встретится один раз за подход' },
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
  const tasksInfo = useRef<HTMLButtonElement>(null)
  const submitting = useRef(false)
  const title = useId()
  const tasksLabel = useId()
  const tasksDescription = useId()
  const tasksExplanation = useId()
  const [draft, setDraft] = useState(() => ({
    ...settings,
    tasks_per_word: settings.tasks_per_word ?? 'all',
    show_illustrations: settings.show_illustrations ?? true,
  }))
  const [showTasksExplanation, setShowTasksExplanation] = useState(false)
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
      onCancel={(event) => {
        if (showTasksExplanation) {
          event.preventDefault()
          setShowTasksExplanation(false)
          tasksInfo.current?.focus()
        } else if (busy) {
          event.preventDefault()
        }
      }}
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
        <div className="study-settings-tasks">
          <div className="study-settings-tasks-heading">
            <span id={tasksLabel}>Упражнения для каждого слова</span>
            <button
              ref={tasksInfo}
              className="study-settings-tasks-info"
              type="button"
              aria-label="Пояснение к выбору упражнений"
              aria-controls={tasksExplanation}
              aria-expanded={showTasksExplanation}
              onClick={() => setShowTasksExplanation((open) => !open)}
            >
              <span aria-hidden="true">ⓘ</span>
            </button>
          </div>
          <div className="segmented" role="group" aria-labelledby={tasksLabel} aria-describedby={tasksDescription}>
            {(['all', 'one'] as const).map((value) => (
              <button key={value} type="button" aria-pressed={value === draft.tasks_per_word} disabled={busy}
                onClick={() => setDraft((current) => ({ ...current, tasks_per_word: value }))}>
                {taskOptions[value].label}
              </button>
            ))}
          </div>
          <p className="study-settings-tasks-description" id={tasksDescription}>{taskOptions[draft.tasks_per_word].description}</p>
          <p className="study-settings-tasks-explanation" id={tasksExplanation} hidden={!showTasksExplanation}>
            Если выбрано 20 слов и для каждого доступны четыре вида, режим „Все виды“ даст 80 основных заданий,
            а „Одно упражнение“ — 20. Во втором режиме задания распределяются между видами примерно поровну.
            Для каждого слова приоритет у вида, в котором оно ещё не показывалось.
          </p>
        </div>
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
        <label className="study-method-switch">
          <span>Показывать иллюстрации</span>
          <input type="checkbox" role="switch" checked={draft.show_illustrations} disabled={busy}
            onChange={(event) => setDraft((current) => ({ ...current, show_illustrations: event.target.checked }))} />
        </label>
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
