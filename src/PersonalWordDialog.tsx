import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { addPersonalWord, addWordTranslation, ApiError, deletePersonalWord, updatePersonalWord } from './api'
import type { CatalogWord, DeletedPersonalWord, PersonalWordResult } from './api'

export type PersonalWordAction = { kind: 'add' } | { kind: 'edit' | 'delete' | 'translation'; word: CatalogWord }

interface Props {
  action: PersonalWordAction
  online: boolean
  onClose: () => void
  onSessionExpired: () => void
  onSave: (result: PersonalWordResult) => void
  onDelete: (word: CatalogWord, result: DeletedPersonalWord) => void
}

export default function PersonalWordDialog({ action, online, onClose, onSessionExpired, onSave, onDelete }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const word = action.kind === 'add' ? undefined : action.word
  const deleting = action.kind === 'delete'
  const title = deleting ? 'Удалить карточку?' : action.kind === 'translation' ? 'Добавить перевод'
    : action.kind === 'edit' ? 'Редактировать карточку' : 'Добавить своё'
  const submitLabel = deleting ? 'Удалить' : 'Сохранить'

  useLayoutEffect(() => {
    const element = dialog.current
    if (element && !element.open) element.showModal()
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !online) return
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      if (action.kind === 'delete') {
        onDelete(action.word, await deletePersonalWord(action.word.id))
      } else if (action.kind === 'translation') {
        onSave(await addWordTranslation(action.word.id, String(form.get('russian')).trim()))
      } else {
        const fields = {
          english: String(form.get('english')).trim(),
          russian: String(form.get('russian')).trim(),
          ipa: String(form.get('ipa')).trim() || null,
        }
        const result = action.kind === 'edit' ? await updatePersonalWord(action.word.id, fields) : await addPersonalWord(fields)
        onSave(result)
      }
      dialog.current?.close()
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onSessionExpired()
      else if (failure instanceof ApiError && failure.status === 422) setError(failure.message)
      else setError(deleting ? 'Не удалось удалить карточку. Повторите попытку.' : 'Не удалось сохранить карточку. Повторите попытку.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      className="personal-word-dialog"
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(event) => { if (busy) event.preventDefault() }}
    >
      <form className="personal-word-form" onSubmit={(event) => void submit(event)} aria-busy={busy}>
        <h2 id={titleId}>{title}</h2>
        {deleting ? (
          <p className="personal-word-name"><strong lang="en">{word?.english}</strong> — {word?.russian}</p>
        ) : action.kind === 'translation' ? (
          <>
            <p className="personal-word-name"><strong lang="en">{word?.english}</strong> — {word?.russian}</p>
            <label>
              Новый перевод
              <input name="russian" required maxLength={255} autoComplete="off" disabled={busy} />
            </label>
          </>
        ) : (
          <fieldset disabled={busy}>
            <label>
              Слово или выражение по-английски
              <input name="english" defaultValue={word?.english} required maxLength={255} lang="en" autoComplete="off" />
            </label>
            <label>
              Перевод
              <input name="russian" defaultValue={word?.russian} required maxLength={255} autoComplete="off" />
            </label>
            <label>
              Транскрипция (необязательно)
              <input name="ipa" defaultValue={word?.ipa ?? ''} maxLength={255} autoComplete="off" spellCheck={false} />
            </label>
          </fieldset>
        )}
        {!online && <p className="inline-error" role="status">Подключитесь к сети, чтобы применить изменения.</p>}
        {error && <p className="inline-error" role="alert">{error}</p>}
        <div className="personal-word-dialog-actions">
          <button type="button" className="secondary-button" disabled={busy} onClick={() => dialog.current?.close()}>Отмена</button>
          <button type="submit" className={deleting ? 'secondary-button personal-word-delete' : 'primary-button'} disabled={busy || !online}>
            {busy ? deleting ? 'Удаляем…' : 'Сохраняем…' : submitLabel}
          </button>
        </div>
      </form>
    </dialog>
  )
}
