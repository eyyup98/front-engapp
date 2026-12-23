import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { ApiError, catalog, previewCatalogStudy, setStudyWordStatus, studyTotals } from './api'
import type { CatalogPage, CatalogSection, CatalogStatus, CatalogStudyPreview, CatalogStudySelection, CatalogTranslation, CatalogWord, DeletedPersonalWord, PersonalWordResult, StudyProgress, StudyTotals, WordSelection } from './api'
import CatalogSelect from './CatalogSelect'
import { personalSectionLabel, readCatalogSettings, saveCatalogSettings, sectionOptions, sortOptions, statusLabels, statusOptions } from './catalogSettings'
import type { CatalogSettings } from './catalogSettings'
import PersonalWordDialog from './PersonalWordDialog'
import type { PersonalWordAction } from './PersonalWordDialog'
import PersonalWordMenu from './PersonalWordMenu'
import StudySettingsDialog from './StudySettingsDialog'
import StudyStatisticsScreen from './StudyStatisticsScreen'
import type { StudySettings } from './study'
import useAnchoredPopover from './useAnchoredPopover'
import useOutsidePointerDown from './useOutsidePointerDown'
import { parseWordLimit } from './wordLimit'

const randomWordCountKey = 'engapp:random-word-count'
const sectionProgressLabel = 'Прогресс по разделам'
const wordPluralRules = new Intl.PluralRules('ru-RU')

function formatWordCount(count: number, forms: { one: string; few: string; many: string }) {
  const form = wordPluralRules.select(count)
  return `${count.toLocaleString('ru-RU')} ${forms[form === 'one' || form === 'few' ? form : 'many']}`
}

function isValidWordCount(count: number) {
  return Number.isSafeInteger(count) && count >= 0
}

function readRandomWordCount() {
  try {
    const count = Number(localStorage.getItem(randomWordCountKey) ?? '0')
    return isValidWordCount(count) ? String(count) : '0'
  } catch {
    return '0'
  }
}

function RemainingWords({ activeCount, newCount }: { activeCount: number; newCount: number }) {
  const remaining = activeCount + newCount
  const newLabel = wordPluralRules.select(newCount) === 'one' ? 'новое' : 'новых'
  return (
    <td>
      {remaining.toLocaleString('ru-RU')}
      {remaining > 0 && (
        <small className="level-progress-breakdown">
          {activeCount.toLocaleString('ru-RU')}&nbsp;в&nbsp;изучении ·&nbsp;{newCount.toLocaleString('ru-RU')}&nbsp;{newLabel}
        </small>
      )}
    </td>
  )
}

interface Props {
  userId: number
  canAddTranslation: boolean
  online: boolean
  catalogRevision: number
  studySettings: StudySettings
  onStudySettingsSaved: (settings: StudySettings) => void
  wordLimitInput: string
  onWordLimitChange: (input: string) => void
  onPrepare: (selection: WordSelection) => void
  onSessionExpired: () => void
  onWordNotice: (english: string, detail: string) => void
}

export default function StudySetup({ userId, canAddTranslation, online, catalogRevision, studySettings, onStudySettingsSaved, wordLimitInput, onWordLimitChange, onPrepare, onSessionExpired, onWordNotice }: Props) {
  const [method, setMethod] = useState<'manual' | 'random'>('manual')
  const [selected, setSelected] = useState(new Map<number, number>())
  const [count, setCount] = useState(readRandomWordCount)
  const [randomSection, setRandomSection] = useState<CatalogSection>('all')
  const [catalogSettings, setCatalogSettings] = useState(() => readCatalogSettings(userId))
  const { search, section, status, sort, direction, page } = catalogSettings
  const [filterControlsOpen, setFilterControlsOpen] = useState(false)
  const filterControlsId = useId()
  const [catalogResult, setCatalogResult] = useState<{ key: string; words?: CatalogPage; error?: string } | null>(null)
  const [previewResult, setPreviewResult] = useState<{ key: string; counts?: CatalogStudyPreview; requestId?: string; error?: string } | null>(null)
  const [totals, setTotals] = useState<StudyProgress | null>(null)
  const [totalsError, setTotalsError] = useState('')
  const [changingTranslationId, setChangingTranslationId] = useState<number | null>(null)
  const [wordStatusError, setWordStatusError] = useState('')
  const pendingStatusChange = useRef(false)
  const [personalAction, setPersonalAction] = useState<PersonalWordAction | null>(null)
  const [studySettingsOpen, setStudySettingsOpen] = useState(false)
  const [statisticsOpen, setStatisticsOpen] = useState(false)
  const statisticsButton = useRef<HTMLButtonElement>(null)
  const [refresh, setRefresh] = useState(0)
  const [levelProgressOpen, setLevelProgressOpen] = useState(false)
  const levelProgress = useRef<HTMLDetailsElement>(null)
  const levelProgressTrigger = useRef<HTMLElement>(null)
  const levelProgressPopover = useRef<HTMLDivElement>(null)
  const query = search.trim()
  const mineOnly = section === 'mine'
  const source = mineOnly ? 'mine' : undefined
  const level = section === 'all' || section === 'mine' ? undefined : section
  const searchLabel = mineOnly ? 'Поиск по своим словам' : 'Поиск по каталогу'
  const catalogKey = JSON.stringify([page, query, section, status, sort, direction])
  const currentCatalog = catalogResult?.key === catalogKey ? catalogResult : null
  const words = currentCatalog?.words
  const catalogError = currentCatalog?.error
  const hasStudyMethod = studySettings.methods.length > 0
  const { wordLimit, valid: wordLimitValid } = parseWordLimit(wordLimitInput)
  const selection = useMemo<CatalogStudySelection>(() => ({
    catalog: { section, status: status || 'all', selected_translation_ids: [...selected.values()] },
    wordLimit,
  }), [section, status, selected, wordLimit])
  const previewKey = JSON.stringify([selection, studySettings.methods, studySettings.tasks_per_word, catalogRevision, refresh])
  const currentPreview = previewResult?.key === previewKey ? previewResult : null
  const preview = currentPreview?.counts
  const taskSummary = [
    preview?.learning_task_count && formatWordCount(preview.learning_task_count, { one: 'задание', few: 'задания', many: 'заданий' }),
    preview?.review_task_count && formatWordCount(preview.review_task_count, { one: 'повтор', few: 'повтора', many: 'повторов' }),
  ].filter(Boolean).join(' + ')

  const closeLevelProgress = useCallback(() => {
    if (levelProgress.current?.open) levelProgress.current.open = false
    setLevelProgressOpen(false)
  }, [])
  useOutsidePointerDown(levelProgress, closeLevelProgress, levelProgressOpen)
  useAnchoredPopover(levelProgressTrigger, levelProgressPopover, levelProgressOpen, closeLevelProgress)

  useEffect(() => {
    saveCatalogSettings(userId, catalogSettings)
  }, [userId, catalogSettings])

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
      else setTotalsError('Не удалось загрузить счётчики слов.')
    })
    return () => controller.abort()
  }, [online, catalogRevision, refresh, onSessionExpired])

  useEffect(() => {
    if (!online || method !== 'manual') return
    const controller = new AbortController()
    void catalog(page, { search: query, level, status: status || undefined, source, sort: sort || undefined, direction }, controller.signal).then((result) => {
      if (controller.signal.aborted) return
      if (page > result.last_page) {
        setCatalogSettings((current) => current.page === page ? { ...current, page: result.last_page } : current)
        return
      }
      setCatalogResult({ key: catalogKey, words: result })
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return
      if (error instanceof ApiError && error.status === 401) onSessionExpired()
      else setCatalogResult({ key: catalogKey, error: 'Не удалось загрузить каталог слов.' })
    })
    return () => controller.abort()
  }, [online, method, page, query, level, status, source, sort, direction, catalogKey, catalogRevision, refresh, onSessionExpired])

  useEffect(() => {
    if (!online || method !== 'manual' || !wordLimitValid || !hasStudyMethod) return
    const controller = new AbortController()
    const requestId = crypto.randomUUID()
    void previewCatalogStudy(selection, requestId, controller.signal).then((counts) => {
      if (!controller.signal.aborted) setPreviewResult({ key: previewKey, counts, requestId })
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return
      if (error instanceof ApiError && error.status === 401) onSessionExpired()
      else setPreviewResult({ key: previewKey, error: 'Не удалось рассчитать состав подхода.' })
    })
    return () => controller.abort()
  }, [online, method, wordLimitValid, hasStudyMethod, selection, previewKey, onSessionExpired])

  function changeCatalog(patch: Partial<CatalogSettings>) {
    setCatalogSettings((current) => ({ ...current, page: 1, ...patch }))
  }

  function toggle(wordId: number, translationId: number) {
    setSelected((previous) => {
      const next = new Map(previous)
      if (next.get(wordId) === translationId) next.delete(wordId)
      else next.set(wordId, translationId)
      return next
    })
  }

  function updateCatalogWord(wordId: number, update: (word: CatalogWord) => CatalogWord | undefined) {
    setCatalogResult((current) => {
      if (current?.key !== catalogKey || !current.words) return current

      const data = current.words.data.flatMap((word) => {
        if (word.id !== wordId) return [word]
        const next = update(word)
        if (!next || (level && level !== next.level) || (mineOnly && !next.is_personal)) return []
        const translations = next.translations.filter((translation) => !status || translation.status === status)
        if (!translations.length) return []
        const currentStatus = (['new', 'learning', 'learned'] as const).find((value) => translations.some((translation) => translation.status === value))!
        return [{ ...next, translations, russian: translations.map((translation) => translation.russian).join(', '), status: currentStatus, is_added: currentStatus !== 'new' }]
      })
      return { ...current, words: { ...current.words, data } }
    })
  }

  function refreshProgress({ new_count, active_count, learned_count }: StudyTotals, removeSelections: number[] = []) {
    setTotals((current) => ({ ...current, new_count, active_count, learned_count }))
    if (removeSelections.length) {
      setSelected((previous) => {
        const next = new Map(previous)
        for (const [wordId, translationId] of next) {
          if (removeSelections.includes(translationId)) next.delete(wordId)
        }
        return next
      })
    }
    setRefresh((previous) => previous + 1)
  }

  function openPersonalDialog(action: PersonalWordAction) {
    setPersonalAction(action)
  }

  function personalWordSaved(result: PersonalWordResult) {
    const { word } = result
    updateCatalogWord(word.id, () => word)
    if (personalAction?.kind === 'translation') {
      refreshProgress(result)
      onWordNotice(word.english, '· перевод добавлен')
      return
    }
    refreshProgress(result, word.translations.filter((translation) => translation.status !== 'new').map(({ id }) => id))
    const source = word.is_personal ? '' : 'из общего словаря '
    onWordNotice(word.english, `${source}· ${statusLabels[word.status]}`)
  }

  function personalWordDeleted(word: CatalogWord, result: DeletedPersonalWord) {
    updateCatalogWord(result.word_id, () => undefined)
    refreshProgress(result, word.translations.map(({ id }) => id))
    onWordNotice(word.english, 'удалено')
  }

  async function changeWordStatus(wordId: number, translationId: number, nextStatus: Exclude<CatalogStatus, 'new'>) {
    if (pendingStatusChange.current) return
    pendingStatusChange.current = true
    setChangingTranslationId(translationId)
    setWordStatusError('')
    try {
      const progress = await setStudyWordStatus(wordId, translationId, nextStatus)
      updateCatalogWord(wordId, (word) => ({ ...word, translations: word.translations.map((translation) => translation.id === translationId
        ? { ...translation, status: progress.status }
        : translation) }))
      refreshProgress(progress, [translationId])
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) onSessionExpired()
      else setWordStatusError(nextStatus === 'learned'
        ? 'Не удалось отметить слово выученным. Повторите попытку.'
        : 'Не удалось вернуть слово в изучение. Повторите попытку.')
    } finally {
      pendingStatusChange.current = false
      setChangingTranslationId(null)
    }
  }

  function translationAction(word: CatalogWord, translation: CatalogTranslation) {
    const label = word.translations_count > 1 ? `${word.english} — ${translation.russian}` : word.english
    const isSelected = selected.get(word.id) === translation.id
    const selectionLabel = isSelected ? 'Выбрано' : 'Выбрать'
    const selectionButton = <button type="button" className="text-button catalog-action" aria-label={`${selectionLabel} ${label}`}
        aria-pressed={isSelected} onClick={() => toggle(word.id, translation.id)}>
        <span aria-hidden="true">{isSelected ? '✓' : '+'}</span>{selectionLabel}
      </button>
    if (translation.status === 'new') return selectionButton
    const learned = translation.status === 'learned'
    const statusLabel = changingTranslationId === translation.id ? (learned ? 'Возвращаем…' : 'Отмечаем…') : (learned ? 'Учить заново' : 'Выучил')
    return <>{word.translations_count > 1 && (!learned || status === 'learned') && selectionButton}<button type="button" className="text-button catalog-action" aria-label={`${statusLabel} ${label}`}
      disabled={changingTranslationId !== null} onClick={() => void changeWordStatus(word.id, translation.id, learned ? 'learning' : 'learned')}>
      <span aria-hidden="true">{learned ? '↻' : '✓'}</span>{statusLabel}
    </button></>
  }

  function changeRandomWordCount(input: HTMLInputElement) {
    setCount(input.value)
    const value = Number(input.value)
    if (input.validity.badInput || !isValidWordCount(value)) return

    try {
      if (input.value === '') localStorage.removeItem(randomWordCountKey)
      else localStorage.setItem(randomWordCountKey, String(value))
    } catch {
      // Keep the current input usable when browser storage is unavailable.
    }
  }

  const amount = Number(count)
  const canPrepare = online && hasStudyMethod && changingTranslationId === null && wordLimitValid
    && (method === 'manual'
      ? (preview?.word_count ?? 0) > 0
      : totals !== null && isValidWordCount(amount) && (amount > 0 || totals.active_count > 0))
  const sectionCounts = (totals?.level_counts ?? []).map(({ level, ...counts }) => ({ section: level, label: level, ...counts }))
  if (totals?.personal_counts) sectionCounts.push({ section: 'mine', label: personalSectionLabel, ...totals.personal_counts })
  const sectionTotals = sectionCounts.reduce((sum, { new_count, active_count, learned_count, total_count }) => ({
    newWords: sum.newWords + new_count,
    active: sum.active + active_count,
    learned: sum.learned + learned_count,
    total: sum.total + total_count,
  }), { newWords: 0, active: 0, learned: 0, total: 0 })

  const visibleTotals = method === 'manual' && section !== 'all'
    ? sectionCounts.find((entry) => entry.section === section)
    : totals
  const totalsLabel = method === 'manual' ? sectionOptions.find((option) => option.value === section)?.label : null
  const progressTotals = visibleTotals && (
    <div className="setup-totals" aria-live="polite" aria-atomic="true">
      {totalsLabel && <span className="setup-totals-section">{totalsLabel} <span aria-hidden="true">·</span></span>}
      <dl className="setup-totals-list">
        <div><dt>Новые</dt><dd>{visibleTotals.new_count}</dd></div>
        <div><dt>В изучении</dt><dd>{visibleTotals.active_count}</dd></div>
        <div><dt>Выучено</dt><dd>{visibleTotals.learned_count}</dd></div>
      </dl>
    </div>
  )

  const setup = (
    <section className="surface setup-panel study-setup-panel" aria-label="Подготовка подхода" hidden={statisticsOpen}>
      <header className="setup-progress">
        <div className="setup-progress-controls">
          {sectionCounts.length > 0 && (
            <details
              className="level-progress"
              ref={levelProgress}
              onToggle={(event) => {
                if (event.target === event.currentTarget) setLevelProgressOpen(event.currentTarget.open)
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Escape' || !event.currentTarget.open) return
                event.preventDefault()
                closeLevelProgress()
                levelProgressTrigger.current?.focus({ preventScroll: true })
              }}
            >
              <summary ref={levelProgressTrigger}>{sectionProgressLabel}</summary>
              <div className="level-progress-popover" ref={levelProgressPopover} popover="manual">
                <table aria-label={sectionProgressLabel}>
                  <thead>
                    <tr>
                      <th scope="col">Раздел</th>
                      <th scope="col">Выучено</th>
                      <th scope="col">Осталось</th>
                      <th scope="col">Всего</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sectionCounts.map(({ section, label, new_count, active_count, learned_count, total_count }) => (
                      <tr key={section}>
                        <th scope="row">{label}</th>
                        <td>{learned_count.toLocaleString('ru-RU')}</td>
                        <RemainingWords activeCount={active_count} newCount={new_count} />
                        <td>{total_count.toLocaleString('ru-RU')}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th scope="row">Итого</th>
                      <td>{sectionTotals.learned.toLocaleString('ru-RU')}</td>
                      <RemainingWords activeCount={sectionTotals.active} newCount={sectionTotals.newWords} />
                      <td>{sectionTotals.total.toLocaleString('ru-RU')}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </details>
          )}
          <button type="button" className="secondary-button statistics-open-button" ref={statisticsButton} onClick={() => {
            closeLevelProgress()
            setStatisticsOpen(true)
          }}>Статистика</button>
          <button
            type="button"
            className="secondary-button add-personal-word"
            aria-haspopup="dialog"
            disabled={!online || changingTranslationId !== null}
            onClick={() => openPersonalDialog({ kind: 'add' })}
          >
            <span aria-hidden="true">+</span> Добавить своё
          </button>
          <button type="button" className="secondary-button study-settings-button" aria-haspopup="dialog" disabled={!online}
            onClick={() => {
              closeLevelProgress()
              setStudySettingsOpen(true)
            }}>
            Настройки обучения
          </button>
        </div>
        {!online && progressTotals}
      </header>
      {studySettingsOpen && (
        <StudySettingsDialog settings={studySettings} online={online} onSaved={onStudySettingsSaved}
          onClose={() => setStudySettingsOpen(false)} onSessionExpired={onSessionExpired} />
      )}

      {online ? (
        <>
          {totalsError && (
            <div className="inline-error" role="alert">
              {totalsError} <button type="button" className="text-button" onClick={() => setRefresh(refresh + 1)}>Повторить</button>
            </div>
          )}
          <div className="setup-body">
            <div className="setup-toolbar">
              <div className="setup-selection-row">
                <div className="segmented selection-method" role="group" aria-label="Способ добавления слов">
                  <button type="button" aria-pressed={method === 'manual'} onClick={() => setMethod('manual')}>Из каталога</button>
                  <button type="button" aria-pressed={method === 'random'} onClick={() => setMethod('random')}>Случайно</button>
                </div>
                {progressTotals}
              </div>
              {method === 'manual' && (
                <div className="catalog-filters">
                  <input
                    type="search"
                    aria-label={searchLabel}
                    placeholder={searchLabel}
                    value={search}
                    onChange={(event) => changeCatalog({ search: event.target.value })}
                  />
                  <button
                    type="button"
                    className="secondary-button catalog-filter-toggle"
                    aria-controls={filterControlsId}
                    aria-expanded={filterControlsOpen}
                    onClick={() => setFilterControlsOpen((open) => !open)}
                  >Фильтры и сортировка</button>
                  <div className="catalog-filter-controls" id={filterControlsId}>
                    <CatalogSelect
                      label="Раздел"
                      value={section}
                      options={sectionOptions}
                      onChange={(section) => changeCatalog({ section })}
                    />
                    <CatalogSelect
                      label="Статус"
                      value={status}
                      options={statusOptions}
                      onChange={(status) => changeCatalog({ status })}
                    />
                    <div className="catalog-sort">
                      <CatalogSelect
                        label="Сортировка"
                        value={sort}
                        options={sortOptions}
                        onChange={(sort) => changeCatalog({ sort })}
                      />
                      <button
                        type="button"
                        className="catalog-sort-direction"
                        aria-label={direction === 'asc' ? 'Сортировать по убыванию' : 'Сортировать по возрастанию'}
                        title={direction === 'asc' ? 'По возрастанию (ASC)' : 'По убыванию (DESC)'}
                        disabled={!sort}
                        onClick={() => changeCatalog({ direction: direction === 'asc' ? 'desc' : 'asc' })}
                      >
                        <span aria-hidden="true">{direction === 'asc' ? '↑' : '↓'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {method === 'manual' ? (
              <div className="catalog">
                {wordStatusError && <div className="inline-error" role="alert">{wordStatusError}</div>}
                {!currentCatalog ? <p role="status">Загружаем каталог…</p> : catalogError ? (
                  <div className="inline-error" role="alert">
                    {catalogError} <button type="button" className="text-button" onClick={() => setRefresh(refresh + 1)}>Повторить</button>
                  </div>
                ) : words && words.data.length > 0 ? (
                  <>
                    <div className="catalog-table-scroll study-catalog-results" tabIndex={0} role="region" aria-label="Каталог слов">
                      <table className="catalog-table study-catalog-table" role="table">
                        <colgroup>
                          <col className="catalog-word-column" />
                          <col />
                          <col className="catalog-section-column" />
                          <col className="catalog-status-column" />
                          <col className="catalog-action-column" />
                        </colgroup>
                        <thead role="rowgroup">
                          <tr role="row">
                            <th scope="col" role="columnheader">Слово</th>
                            <th scope="col" role="columnheader">Перевод</th>
                            <th scope="col" role="columnheader">Раздел</th>
                            <th scope="col" role="columnheader">Статус</th>
                            <th scope="col" role="columnheader">Действие</th>
                          </tr>
                        </thead>
                        <tbody role="rowgroup">
                          {words.data.map((word) => {
                            const sectionLabel = word.is_personal ? personalSectionLabel : word.level ?? '—'
                            const multi = word.translations.length > 1
                            const translation = word.translations[0]
                            return (
                              <tr key={word.id} role="row" data-word-id={word.id} className={multi ? 'catalog-multiple-meanings' : undefined}>
                                <th scope="row" role="rowheader" className="catalog-word">
                                  <span lang="en">{word.english}</span>
                                  {canAddTranslation && !word.is_personal && <button type="button" className="text-button catalog-add-translation"
                                    aria-label={`Добавить перевод ${word.english}`} onClick={() => openPersonalDialog({ kind: 'translation', word })}>Добавить перевод</button>}
                                </th>
                                {multi ? (
                                  <td role="cell" colSpan={4} className="catalog-meanings-cell">
                                    <div className="catalog-meaning-list">
                                      {word.translations.map((meaning, index) => (
                                        <div className="catalog-meaning-row" key={meaning.id} data-translation-id={meaning.id}>
                                          <span className="catalog-meaning-text">{meaning.russian}</span>
                                          {index === 0 ? <span className="catalog-meaning-section">{sectionLabel}</span> : <span aria-hidden="true" />}
                                          <span className="catalog-meaning-status"><span className="catalog-status" data-status={meaning.status}>{statusLabels[meaning.status]}</span></span>
                                          <div className="catalog-row-actions">{translationAction(word, meaning)}</div>
                                        </div>
                                      ))}
                                    </div>
                                  </td>
                                ) : <>
                                  <td role="cell" className="catalog-translation">{translation.russian}</td>
                                  <td role="cell" className="catalog-section">{sectionLabel}</td>
                                  <td role="cell" className="catalog-status-cell">
                                    <span className="catalog-status" data-status={translation.status}>{statusLabels[translation.status]}</span>
                                  </td>
                                  <td role="cell" className="catalog-action-cell">
                                    <div className="catalog-row-actions">
                                      {translationAction(word, translation)}
                                      {word.is_personal && (
                                        <PersonalWordMenu english={word.english} disabled={changingTranslationId !== null}
                                          onEdit={() => openPersonalDialog({ kind: 'edit', word })}
                                          onDelete={() => openPersonalDialog({ kind: 'delete', word })} />
                                      )}
                                    </div>
                                  </td>
                                </>}
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    </div>
                    {words.last_page > 1 && (
                      <nav className="catalog-pages" aria-label="Страницы каталога">
                        <button type="button" className="secondary-button" disabled={page <= 1} onClick={() => changeCatalog({ page: page - 1 })}>Назад</button>
                        <span>{words.current_page} из {words.last_page}</span>
                        <button type="button" className="secondary-button" disabled={page >= words.last_page} onClick={() => changeCatalog({ page: page + 1 })}>Дальше</button>
                      </nav>
                    )}
                  </>
                ) : <p>Слова не найдены.</p>}
              </div>
            ) : (
              <div className="random-fields">
                <label className="count-field">
                  <span>Сколько новых слов добавить</span>
                  <input type="number" min="0" step="1" inputMode="numeric" value={count} onChange={(event) => changeRandomWordCount(event.currentTarget)} />
                </label>
                <CatalogSelect label="Раздел" value={randomSection} options={sectionOptions} onChange={setRandomSection} />
              </div>
            )}
          </div>
          <footer className={method === 'manual' ? 'setup-footer setup-footer-catalog' : 'setup-footer'}>
            {method === 'manual' && (
              <div className="setup-preview" aria-live="polite">
                {wordLimitValid && hasStudyMethod && (
                  <>
                    {preview?.word_count ? (
                      <>
                        <p className="setup-preview-count">
                          В подходе — {formatWordCount(preview.word_count, { one: 'слово', few: 'слова', many: 'слов' })}
                        </p>
                        {taskSummary && <p>{taskSummary}</p>}
                        {preview.other_count > 0 && (
                          <p>{preview.section_count} из {mineOnly ? `«${personalSectionLabel}»` : section} · {preview.other_count} из других разделов</p>
                        )}
                        {preview.new_count > 0 && (
                          <p>Добавим {formatWordCount(preview.new_count, { one: 'новое слово', few: 'новых слова', many: 'новых слов' })}</p>
                        )}
                      </>
                    ) : preview ? (
                      <p>Нет подходящих слов для подхода. Выберите другой раздел или статус.</p>
                    ) : currentPreview?.error ? (
                      <p className="inline-error">
                        {currentPreview.error} <button type="button" className="text-button" onClick={() => setRefresh(refresh + 1)}>Повторить</button>
                      </p>
                    ) : (
                      <p>Подбираем слова…</p>
                    )}
                  </>
                )}
              </div>
            )}
            <div className="setup-start">
              {!hasStudyMethod && (
                <p className="study-method-hint" id="study-method-hint" role="status">
                  Включите хотя бы один способ в настройках обучения.
                </p>
              )}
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
                aria-describedby={hasStudyMethod ? undefined : 'study-method-hint'}
                onClick={() => onPrepare(method === 'manual'
                  ? { ...selection, requestId: currentPreview?.requestId }
                  : { count: amount, section: randomSection, wordLimit })}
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
      {personalAction && (
        <PersonalWordDialog
          action={personalAction}
          online={online}
          onClose={() => setPersonalAction(null)}
          onSessionExpired={onSessionExpired}
          onSave={personalWordSaved}
          onDelete={personalWordDeleted}
        />
      )}
    </section>
  )

  return (
    <>
      {setup}
      {statisticsOpen && <StudyStatisticsScreen key={userId} userId={userId} online={online} onSessionExpired={onSessionExpired} onBack={() => {
        setStatisticsOpen(false)
        window.requestAnimationFrame(() => statisticsButton.current?.focus())
      }} />}
    </>
  )
}
