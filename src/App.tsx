import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ApiError, addRandomWords, currentUser, login, logout, preparePacket, sendCompletion } from './api'
import type { User, WordSelection } from './api'
import {
  AttemptChanged, cacheApplication, cacheIllustrations, cacheRecordings, cardsWithAvailableAudio, readAttempt, readIdentity, registerStudyWorker,
  removeAttempt, saveAttempt, writeIdentity,
} from './offline'
import { changeWordStatus, chooseAnswer, defaultStudySettings, finish, hasAcceptedAnswer, moveSpellingTile, reveal, start, stepAfterCorrect, summarize } from './study'
import type { Attempt, StudySettings } from './study'
import type { PlayAnswer } from './usePronunciation'
import StudyCard from './StudyCard'
import StudySetup from './StudySetup'
import EnglishGalaxySyncDialog from './EnglishGalaxySyncDialog'
import useOutsidePointerDown from './useOutsidePointerDown'
import { readWordLimit, saveWordLimit } from './wordLimit'
import { useVisualViewport } from './viewport'
import './App.css'
import './Mobile.css'

interface Plan {
  selection: WordSelection
  requestId?: string
  added?: boolean
}

interface Preparation {
  message: string
  hasPartialAudio?: boolean
}

function describeError(error: unknown): string {
  if (error instanceof ApiError && error.status === 401) return 'Войдите снова, чтобы продолжить.'
  if (error instanceof TypeError || (error instanceof Error && error.name === 'TimeoutError')) {
    return 'Сервер недоступен. Проверьте подключение и повторите попытку.'
  }
  if (error instanceof DOMException) return 'Не удалось сохранить данные на устройстве.'
  return error instanceof Error ? error.message : 'Операцию не удалось завершить.'
}

function LoginForm({ busy, onLogin }: { busy: boolean; onLogin: (email: string, password: string) => void }) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    const email = String(values.get('email')).trim()
    const password = String(values.get('password'))
    onLogin(email, password)
    const passwordInput = form.elements.namedItem('password')
    if (passwordInput instanceof HTMLInputElement) passwordInput.value = ''
  }

  return (
    <form className="surface login-panel" onSubmit={submit}>
      <h1>Вход в EngApp</h1>
      <label>
        Электронная почта
        <input type="email" name="email" autoComplete="username" required />
      </label>
      <label>
        Пароль
        <input type="password" name="password" autoComplete="current-password" required />
      </label>
      <button type="submit" className="primary-button" disabled={busy}>
        {busy ? 'Входим…' : 'Войти'}
      </button>
    </form>
  )
}

interface PausedStudyProps {
  attempt: Attempt
  busy: boolean
  onResume: () => void
  onFinish: () => void
}

function PausedStudy({ attempt, busy, onResume, onFinish }: PausedStudyProps) {
  const summary = summarize(attempt)
  const stats = [
    { label: 'Показано', value: summary.shown },
    { label: 'Верно', value: summary.correct },
    { label: 'Ошибки', value: summary.incorrect },
    { label: 'С подсказкой', value: summary.hinted },
    { label: 'Выучено', value: summary.learned },
    { label: 'Учим заново', value: summary.relearning },
  ]

  return (
    <section className="surface result-panel" aria-labelledby="results-title">
      <h1 id="results-title">Подход на паузе</h1>
      <dl className="result-stats">
        {stats.map((item) => <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}
      </dl>
      <div className="result-actions">
        <button className="primary-button" type="button" disabled={busy} onClick={onResume}>Продолжить</button>
        <button className="secondary-button" type="button" disabled={busy} onClick={onFinish}>Завершить подход</button>
      </div>
    </section>
  )
}

interface CompletionStatusProps {
  busy: boolean
  online: boolean
  confirmed: boolean
  syncError: string
  onRetry: () => void
}

function CompletionStatus({ busy, online, confirmed, syncError, onRetry }: CompletionStatusProps) {
  const canSync = online || confirmed
  const message = canSync
    ? syncError || (confirmed ? 'Открываем каталог…' : 'Отправляем результат…')
    : 'Результат сохранён на устройстве. Отправим при подключении'

  return (
    <section className="surface result-panel" aria-label="Сохранение результата">
      <p className="sync-status" role="status">{message}</p>
      {canSync && syncError && (
        <div className="result-actions">
          <button className="secondary-button" type="button" disabled={busy} onClick={onRetry}>Повторить отправку</button>
        </div>
      )}
    </section>
  )
}

export default function App() {
  useVisualViewport()
  const [user, setUser] = useState<User | null>(null)
  const [attempt, setAttempt] = useState<Attempt | null>(null)
  const [wordLimitInput, setWordLimitInput] = useState(readWordLimit)
  const [booting, setBooting] = useState(true)
  const [needsLogin, setNeedsLogin] = useState(false)
  const [online, setOnline] = useState(navigator.onLine)
  const [busy, setBusy] = useState(false)
  const [learnedFeedback, setLearnedFeedback] = useState<{ packetId: string; revision: number } | null>(null)
  const [error, setError] = useState('')
  const [syncError, setSyncError] = useState('')
  const [wordNotice, setWordNotice] = useState<{ english: string; detail: string } | null>(null)
  const [randomAdded, setRandomAdded] = useState<number | null>(null)
  const [preparation, setPreparation] = useState<Preparation | null>(null)
  const [galaxySyncOpen, setGalaxySyncOpen] = useState(false)
  const [catalogRevision, setCatalogRevision] = useState(0)
  const refreshCatalog = useCallback(() => setCatalogRevision((revision) => revision + 1), [])
  const account = useRef<HTMLDetailsElement>(null)
  const accountButton = useRef<HTMLElement>(null)
  const closeAccount = useCallback(() => {
    if (account.current?.open) account.current.open = false
  }, [])
  useOutsidePointerDown(account, closeAccount)

  const preparing = preparation !== null || attempt?.phase === 'preparing'
  const lock = useRef(false)
  const plan = useRef<Plan | null>(null)

  useEffect(() => {
    if (!learnedFeedback) return
    const timer = window.setTimeout(() => {
      setLearnedFeedback((current) => current === learnedFeedback ? null : current)
    }, 1620)
    return () => window.clearTimeout(timer)
  }, [learnedFeedback])

  useEffect(() => {
    if (!wordNotice) return
    const timer = window.setTimeout(() => {
      setWordNotice((current) => current === wordNotice ? null : current)
    }, 3000)
    return () => window.clearTimeout(timer)
  }, [wordNotice])

  useEffect(() => {
    if (randomAdded === null || preparing) return
    const timer = window.setTimeout(() => setRandomAdded(null), 4200)
    return () => window.clearTimeout(timer)
  }, [randomAdded, preparing])

  useEffect(() => {
    const controller = new AbortController()

    async function initialize() {
      const cachedUser = await readIdentity()
      let identity = cachedUser ?? null
      let expired = false

      if (navigator.onLine) {
        try {
          identity = (await currentUser(controller.signal)).user
          await writeIdentity(identity)
        } catch (failure) {
          if (controller.signal.aborted) return
          if (failure instanceof ApiError && failure.status === 401) expired = true
          else if (!cachedUser) setError(describeError(failure))
        }
      }

      const saved = identity ? await readAttempt(identity.id) : null
      if (controller.signal.aborted) return
      setUser(identity)
      setAttempt(saved ?? null)
      setNeedsLogin(expired)
    }

    void registerStudyWorker().catch(() => undefined)
    void initialize().catch((failure: unknown) => {
      if (!controller.signal.aborted) setError(describeError(failure))
    }).finally(() => {
      if (!controller.signal.aborted) setBooting(false)
    })

    const disconnected = () => setOnline(false)
    const connected = () => {
      setOnline(navigator.onLine)
      if (navigator.onLine) setSyncError('')
    }
    window.addEventListener('online', connected)
    window.addEventListener('offline', disconnected)
    window.addEventListener('focus', connected)
    return () => {
      controller.abort()
      window.removeEventListener('online', connected)
      window.removeEventListener('offline', disconnected)
      window.removeEventListener('focus', connected)
    }
  }, [])

  const sessionExpired = useCallback(() => {
    setGalaxySyncOpen(false)
    setWordNotice(null)
    setNeedsLogin(true)
  }, [])

  const run = useCallback(async (task: () => Promise<void>) => {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError('')
    try {
      await task()
    } catch (failure) {
      if (failure instanceof AttemptChanged) setAttempt(failure.current)
      if (failure instanceof ApiError && failure.status === 401) setNeedsLogin(true)
      setError(describeError(failure))
    } finally {
      lock.current = false
      setBusy(false)
    }
  }, [])

  const persist = useCallback(async (previous: Attempt | null, next: Attempt) => {
    const saved = await saveAttempt(previous, next)
    setAttempt(saved)
    return saved
  }, [])

  const openSetup = useCallback(async (previous: Attempt) => {
    await removeAttempt(previous)
    setAttempt(null)
  }, [])

  const advanceAfterAnswer = useCallback((previous: Attempt) => {
    const next = stepAfterCorrect(previous)
    if (next !== previous) void run(async () => { await persist(previous, next) })
  }, [persist, run])

  useEffect(() => {
    const completion = attempt?.completion
    if (busy || booting || needsLogin || syncError || !user || attempt?.phase !== 'finished'
        || attempt.userId !== user.id || !completion) return
    if (!online && !completion.summary) return

    const timer = window.setTimeout(() => {
      void run(async () => {
        try {
          // A legacy attempt may already contain the server's acknowledgement.
          if (!completion.summary) await sendCompletion(attempt.packet.id, completion.body)
          await openSetup(attempt)
        } catch (failure) {
          if (failure instanceof AttemptChanged || (failure instanceof ApiError && failure.status === 401)) throw failure
          setSyncError(describeError(failure))
        }
      })
    }, 0)
    return () => window.clearTimeout(timer)
  }, [attempt, booting, busy, needsLogin, online, openSetup, run, syncError, user])

  function submitLogin(email: string, password: string) {
    void run(async () => {
      try {
        const identity = (await login(email, password)).user
        const saved = await readAttempt(identity.id)
        await writeIdentity(identity)
        if (user?.id !== identity.id) {
          plan.current = null
          setPreparation(null)
          setWordLimitInput('')
        }
        setUser(identity)
        setAttempt(saved ?? null)
        setNeedsLogin(false)
        setSyncError('')
      } catch (failure) {
        if (failure instanceof ApiError && failure.status === 422) throw new Error('Проверьте почту и пароль.')
        throw failure
      }
    })
  }

  function signOut() {
    void run(async () => {
      await logout()
      await writeIdentity(null)
      setUser(null)
      setAttempt(null)
      setPreparation(null)
      setWordNotice(null)
      setRandomAdded(null)
      setGalaxySyncOpen(false)
      setWordLimitInput('')
      plan.current = null
    })
  }

  function prepare(selection?: WordSelection, useSavedAudio = false) {
    if (!user || lock.current) return
    if (selection) {
      if (!(user.study_settings ?? defaultStudySettings).methods.length) return
      plan.current = { selection, requestId: 'catalog' in selection ? selection.requestId : undefined }
      setWordNotice(null)
      setRandomAdded(null)
    }
    setPreparation({ message: 'Запрашиваем карточки…' })

    void run(async () => {
      let draft = attempt?.phase === 'preparing' ? attempt : null
      if (!draft) {
        const currentPlan = plan.current
        if (!currentPlan) throw new Error('Выберите слова для нового подхода.')
        const { selection: words } = currentPlan
        if ('catalog' in words) {
          currentPlan.requestId ??= crypto.randomUUID()
        } else if (words.count > 0 && !currentPlan.added) {
          currentPlan.requestId ??= crypto.randomUUID()
          const result = await addRandomWords(words.count, words.section, currentPlan.requestId)
          setRandomAdded(result.added_word_ids.length)
          if (result.active_count === 0) {
            plan.current = null
            setPreparation(null)
            throw new Error('В выбранном разделе нет новых слов. Выберите другой раздел.')
          }
          currentPlan.added = true
        }
        const packet = await preparePacket(words, currentPlan.requestId)
        if (packet.cards.length === 0) throw new Error('Сервер вернул пустой набор карточек.')
        draft = await persist(null, {
          userId: user.id,
          revision: 0,
          packet,
          phase: 'preparing',
          index: 0,
          history: [],
          skippedWordIds: [],
        })
      }

      let audio: Awaited<ReturnType<typeof cacheRecordings>> | null = null
      if (!useSavedAudio) {
        setPreparation({ message: 'Сохраняем файлы приложения…' })
        await cacheApplication()
        audio = await cacheRecordings(draft.packet.cards, (done, total) => {
          if (total) setPreparation({ message: 'Загружаем озвучку ' + done + ' из ' + total + '…' })
        })
      }
      const cards = await cardsWithAvailableAudio(draft.packet.cards)
      if (cards.length === 0) {
        setPreparation({ message: 'Не удалось подготовить аудирование. Повторите загрузку или включите другой способ обучения.' })
        return
      }
      if (audio && audio.failed > 0) {
        const total = audio.saved + audio.failed + audio.unavailable
        setPreparation({
          message: 'Загружено ' + audio.saved + ' из ' + total + ' записей. Повторите загрузку или начните с доступной озвучкой.',
          hasPartialAudio: true,
        })
        return
      }

      await cacheIllustrations(cards, (done, total) => {
        if (total) setPreparation({ message: 'Загружаем иллюстрации ' + done + ' из ' + total + '…' })
      })
      await persist(draft, start({ ...draft, packet: { ...draft.packet, cards } }))
      plan.current = null
      setPreparation(null)
    })
  }

  function backToWords() {
    void run(async () => {
      if (attempt?.phase === 'preparing') await openSetup(attempt)
      plan.current = null
      setPreparation(null)
    })
  }

  function update(updateAttempt: (previous: Attempt) => Attempt, options: { showLearnedFeedback?: boolean; playAnswer?: PlayAnswer } = {}) {
    if (!attempt || lock.current) return
    const next = updateAttempt(attempt)
    if (next === attempt) return

    void run(async () => {
      // Start playback inside the answer's click handler, before IndexedDB yields.
      const cancelAudio = options.playAnswer && hasAcceptedAnswer(next) ? options.playAnswer() : undefined
      try {
        const saved = await persist(attempt, next)
        if (options.showLearnedFeedback && saved.phase === 'active') {
          setLearnedFeedback({ packetId: saved.packet.id, revision: saved.revision })
        }
      } catch (failure) {
        cancelAudio?.()
        throw failure
      }
    })
  }

  function updateStudySettings(settings: StudySettings) {
    if (!user) return
    const identity = { ...user, study_settings: settings }
    setUser(identity)
    void writeIdentity(identity).catch(() => undefined)
  }

  function showWordNotice(english: string, detail: string) {
    setRandomAdded(null)
    setWordNotice({ english, detail })
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true"><span>A–Z</span></span>
          <div className="brand-label"><strong>EngApp</strong><span>Учим слова</span></div>
        </div>
        <div className="header-controls">
          {!online && <span className="offline-indicator"><span aria-hidden="true" />Офлайн</span>}
          {!booting && user && !needsLogin && (
            <details ref={account} className="account">
              <summary ref={accountButton} aria-label="Аккаунт"><span className="person-icon" aria-hidden="true" /></summary>
              <div className="account-panel">
                <strong>{user.name}</strong>
                <span>{user.email}</span>
                {user.can_sync_english_galaxy && (
                  <button type="button" className="text-button account-sync-button" disabled={!online || busy} onClick={() => {
                    closeAccount()
                    setGalaxySyncOpen(true)
                  }}>Обновить словарь English Galaxy</button>
                )}
                <button type="button" className="text-button" disabled={!online || busy} onClick={signOut}>Выйти</button>
              </div>
            </details>
          )}
        </div>
      </header>

      {user?.can_sync_english_galaxy && !needsLogin && galaxySyncOpen && (
        <EnglishGalaxySyncDialog online={online} onUpdated={refreshCatalog} onSessionExpired={sessionExpired} onClose={() => {
          setGalaxySyncOpen(false)
          accountButton.current?.focus()
        }} />
      )}

      <div className="app-toast-slot" role="status">
        {wordNotice ? (
          <p className="app-toast">
            «<span className="app-toast-value" lang="en">{wordNotice.english}</span>» {wordNotice.detail}
          </p>
        ) : randomAdded !== null && (
          <p className="app-toast">
            Добавлено новых слов — <span className="app-toast-value">{randomAdded.toLocaleString('ru-RU')}</span>
          </p>
        )}
      </div>

      <main className="app-main">
        {error && <div className="notice" role="alert">{error}</div>}
        {booting ? <p className="loading" role="status">Загружаем EngApp…</p>
          : !user || needsLogin ? <LoginForm busy={busy} onLogin={submitLogin} />
          : preparing ? (
            <section className="surface preparation-panel" aria-labelledby="prepare-title" aria-busy={busy}>
              {busy && <span className="loader" aria-hidden="true" />}
              <h1 id="prepare-title">Готовим слова для изучения…</h1>
              <p role="status">{preparation?.message ?? 'Подготовку можно продолжить.'}</p>
              {!busy && (
                <div className="result-actions">
                  <button type="button" className="primary-button" disabled={!online} onClick={() => prepare()}>Повторить подготовку</button>
                  {preparation?.hasPartialAudio && (
                    <button type="button" className="secondary-button" onClick={() => prepare(undefined, true)}>
                      Начать с доступной озвучкой
                    </button>
                  )}
                  <button type="button" className="text-button" onClick={backToWords}>Назад к словам</button>
                </div>
              )}
            </section>
          ) : !attempt ? (
            <StudySetup
              key={user.id}
              userId={user.id}
              canAddTranslation={Boolean(user.can_sync_english_galaxy)}
              online={online}
              catalogRevision={catalogRevision}
              studySettings={user.study_settings ?? defaultStudySettings}
              onStudySettingsSaved={updateStudySettings}
              wordLimitInput={wordLimitInput}
              onWordLimitChange={(input) => {
                setWordLimitInput(input)
                saveWordLimit(input)
              }}
              onPrepare={prepare}
              onSessionExpired={sessionExpired}
              onWordNotice={showWordNotice}
            />
          ) : attempt.phase === 'active' ? (
            <StudyCard
              attempt={attempt}
              busy={busy}
              learnedFeedbackRevision={learnedFeedback?.packetId === attempt.packet.id ? learnedFeedback.revision : null}
              onAnswer={(id, playAnswer) => update((previous) => chooseAnswer(previous, id), { playAnswer })}
              onSpellingTile={(id, playAnswer, target) => update((previous) => moveSpellingTile(previous, id, target), { playAnswer })}
              onAdvance={advanceAfterAnswer}
              onAccent={(accent) => update((previous) => ({ ...previous, accent }))}
              onReveal={() => update(reveal)}
              onStatus={(type) => update((previous) => changeWordStatus(previous, type), { showLearnedFeedback: type === 'learned' })}
              onPause={() => update((previous) => ({ ...previous, phase: 'paused' }))}
            />
          ) : attempt.phase === 'paused' ? (
            <PausedStudy
              attempt={attempt}
              busy={busy}
              onResume={() => update((previous) => ({ ...previous, phase: 'active' }))}
              onFinish={() => update((previous) => finish(previous, 'early'))}
            />
          ) : (
            <CompletionStatus
              busy={busy}
              online={online}
              confirmed={Boolean(attempt.completion?.summary)}
              syncError={syncError}
              onRetry={() => setSyncError('')}
            />
          )}
      </main>
    </div>
  )
}
