import { useEffect, useState } from 'react'
import { ApiError, catalog, relearnWord, studyTotals } from './api'
import type { CatalogPage, CatalogStatus, StudyProgress, WordSelection } from './api'

const levels = ['A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2']
const statusLabels: Record<CatalogStatus, string> = {
  new: 'Новые',
  learning: 'В изучении',
  learned: 'Выучено',
}

interface Props {
  online: boolean
  wordLimitInput: string
  onWordLimitChange: (input: string) => void
  onPrepare: (selection: WordSelection) => void
  onSessionExpired: () => void
}

export default function StudySetup({ online, wordLimitInput, onWordLimitChange, onPrepare, onSessionExpired }: Props) {
  const [method, setMethod] = useState<'manual' | 'random'>('manual')
  const [selected, setSelected] = useState(new Set<number>())
  const [count, setCount] = useState('0')
  const [search, setSearch] = useState('')
  const [level, setLevel] = useState('')
  const [status, setStatus] = useState<CatalogStatus | ''>('')
  const [page, setPage] = useState(1)
  const [catalogResult, setCatalogResult] = useState<{ key: string; words?: CatalogPage; error?: string } | null>(null)
  const [totals, setTotals] = useState<StudyProgress | null>(null)
  const [totalsError, setTotalsError] = useState('')
  const [relearningWordId, setRelearningWordId] = useState<number | null>(null)
  const [relearnError, setRelearnError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const query = search.trim()
  const catalogKey = JSON.stringify([page, query, level, status, refresh])
  const currentCatalog = catalogResult?.key === catalogKey ? catalogResult : null
  const words = currentCatalog?.words
  const catalogError = currentCatalog?.error

  useEffect(() => {
    if (!online) return
    const controller = new AbortController()
    void studyTotals(controller.signal).then((value) => {
      if (controller.signal.aborted) return
      setTotals(value)
      setTotalsError('')
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return
      if (error instanceof ApiError && error.status === 401) onSessionExpired()
      else setTotalsError('Не удалось загрузить количество слов в изучении.')
    })
    return () => controller.abort()
  }, [online, refresh, onSessionExpired])

  useEffect(() => {
    if (!online || method !== 'manual') return
    const controller = new AbortController()
    void catalog(page, { search: query, level, status: status || undefined }, controller.signal).then((result) => {
      if (controller.signal.aborted) return
      if (page > result.last_page) {
        setPage(result.last_page)
        return
      }
      setCatalogResult({ key: catalogKey, words: result })
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return
      if (error instanceof ApiError && error.status === 401) onSessionExpired()
      else setCatalogResult({ key: catalogKey, error: 'Не удалось загрузить каталог слов.' })
    })
    return () => controller.abort()
  }, [online, method, page, query, level, status, catalogKey, onSessionExpired])

  function toggle(id: number) {
    setSelected((previous) => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function returnToLearning(wordId: number) {
    if (relearningWordId !== null) return
    setRelearningWordId(wordId)
    setRelearnError('')
    try {
      await relearnWord(wordId)
      setRefresh((previous) => previous + 1)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onSessionExpired()
      else setRelearnError('Не удалось вернуть слово в изучение. Повторите попытку.')
    } finally {
      setRelearningWordId(null)
    }
  }

  const amount = method === 'manual' ? selected.size : Number(count)
  const limitText = wordLimitInput.trim()
  const wordLimit = limitText ? Number(limitText) : undefined
  const wordLimitValid = wordLimit === undefined
    || (/^[0-9]+$/.test(limitText) && Number.isSafeInteger(wordLimit) && wordLimit >= 1)
  const canPrepare = online && relearningWordId === null && totals !== null && wordLimitValid
    && Number.isSafeInteger(amount) && amount >= 0 && (amount > 0 || totals.active_count > 0)

  return (
    <section className="surface setup-panel" aria-labelledby="setup-title">
      <header className="panel-heading">
        <h1 id="setup-title">Новый подход</h1>
        {totals && (
          <dl className="setup-totals" aria-live="polite">
            <div><dt>В изучении</dt><dd>{totals.active_count}</dd></div>
            <div><dt>Выучено</dt><dd>{totals.learned_count}</dd></div>
          </dl>
        )}
        {totals?.level_counts && (
          <details className="level-progress">
            <summary>Прогресс по уровням</summary>
            <table aria-label="Прогресс по уровням">
              <thead>
                <tr>
                  <th scope="col">Уровень</th>
                  <th scope="col">Выучено</th>
                  <th scope="col">Всего</th>
                </tr>
              </thead>
              <tbody>
                {totals.level_counts.map(({ level, learned_count, total_count }) => (
                  <tr key={level}>
                    <th scope="row">{level}</th>
                    <td>{learned_count.toLocaleString('ru-RU')}</td>
                    <td>{total_count.toLocaleString('ru-RU')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        )}
      </header>

      {online ? (
        <>
          {totalsError && (
            <div className="inline-error" role="alert">
              {totalsError} <button type="button" className="text-button" onClick={() => setRefresh(refresh + 1)}>Повторить</button>
            </div>
          )}
          <div className="setup-body">
            <h2>Добавить слова</h2>
            <div className="segmented selection-method" role="group" aria-label="Способ добавления">
              <button type="button" aria-pressed={method === 'manual'} onClick={() => setMethod('manual')}>Из каталога</button>
              <button type="button" aria-pressed={method === 'random'} onClick={() => setMethod('random')}>Случайно</button>
            </div>

            {method === 'manual' ? (
              <div className="catalog">
                <div className="catalog-filters">
                  <input
                    type="search"
                    aria-label="Поиск по каталогу"
                    placeholder="Поиск по каталогу"
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value)
                      setPage(1)
                    }}
                  />
                  <label>
                    <span>Уровень</span>
                    <select
                      value={level}
                      onChange={(event) => {
                        setLevel(event.target.value)
                        setPage(1)
                      }}
                    >
                      <option value="">Все уровни</option>
                      {levels.map((value) => <option key={value} value={value}>{value}</option>)}
                    </select>
                  </label>
                  <label>
                    <span>Статус</span>
                    <select
                      value={status}
                      onChange={(event) => {
                        setStatus(event.target.value as CatalogStatus | '')
                        setPage(1)
                      }}
                    >
                      <option value="">Все статусы</option>
                      {Object.entries(statusLabels).map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </select>
                  </label>
                </div>
                {relearnError && <div className="inline-error" role="alert">{relearnError}</div>}
                {!currentCatalog ? <p role="status">Загружаем каталог…</p> : catalogError ? (
                  <div className="inline-error" role="alert">
                    {catalogError} <button type="button" className="text-button" onClick={() => setRefresh(refresh + 1)}>Повторить</button>
                  </div>
                ) : words && words.data.length > 0 ? (
                  <>
                    <ul className="word-list" aria-label="Каталог слов">
                      {words.data.map((word) => {
                        const isNew = word.status === 'new'
                        const Row = isNew ? 'label' : 'div'
                        return (
                          <li key={word.id}>
                            <Row className={isNew ? 'word-row word-row-selectable' : 'word-row'}>
                              {isNew && (
                                <input
                                  type="checkbox"
                                  checked={selected.has(word.id)}
                                  onChange={() => toggle(word.id)}
                                />
                              )}
                              <span className="catalog-word" lang="en">{word.english}</span>
                              <span className="catalog-translation">{word.russian}</span>
                              {isNew ? (
                                <span className="catalog-level">{word.level}</span>
                              ) : (
                                <div className="catalog-word-state">
                                  <span className="catalog-status">{statusLabels[word.status]}</span>
                                  {word.status === 'learned' && (
                                    <button
                                      type="button"
                                      className="text-button"
                                      aria-label={`Учить заново ${word.english}`}
                                      disabled={relearningWordId !== null}
                                      onClick={() => void returnToLearning(word.id)}
                                    >
                                      {relearningWordId === word.id ? 'Возвращаем…' : 'Учить заново'}
                                    </button>
                                  )}
                                </div>
                              )}
                            </Row>
                          </li>
                        )
                      })}
                    </ul>
                    {words.last_page > 1 && (
                      <nav className="catalog-pages" aria-label="Страницы каталога">
                        <button type="button" className="secondary-button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Назад</button>
                        <span>{words.current_page} из {words.last_page}</span>
                        <button type="button" className="secondary-button" disabled={page >= words.last_page} onClick={() => setPage(page + 1)}>Дальше</button>
                      </nav>
                    )}
                  </>
                ) : <p>Слова не найдены.</p>}
              </div>
            ) : (
              <label className="count-field">
                <span>Сколько новых слов добавить</span>
                <input type="number" min="0" step="1" inputMode="numeric" value={count} onChange={(event) => setCount(event.target.value)} />
              </label>
            )}
          </div>
          <footer className="setup-footer">
            {method === 'manual' && <span>Выбрано {selected.size}</span>}
            <div className="setup-start">
              <label className="count-field">
                <span>Слов за подход</span>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="Все"
                  value={wordLimitInput}
                  aria-invalid={!wordLimitValid}
                  aria-describedby={wordLimitValid ? undefined : 'study-word-limit-error'}
                  onChange={(event) => onWordLimitChange(event.target.value)}
                />
              </label>
              <button
                type="button"
                className="primary-button"
                disabled={!canPrepare}
                onClick={() => onPrepare(method === 'manual' ? { ids: [...selected], wordLimit } : { count: amount, wordLimit })}
              >
                Начать подход
              </button>
            </div>
          </footer>
          {!wordLimitValid && (
            <p className="inline-error" id="study-word-limit-error" role="alert">
              Укажите целое число от 1 или оставьте поле пустым.
            </p>
          )}
        </>
      ) : <p>Подключитесь к сети, чтобы открыть каталог и подготовить подход.</p>}
    </section>
  )
}
