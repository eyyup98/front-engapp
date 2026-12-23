import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { ApiError, studyStatistics } from './api'
import type { StudyStatisticsFilters, StudyStatisticsReport, StudyStatisticsWord } from './api'
import CatalogSelect from './CatalogSelect'
import StatisticsDynamics from './StatisticsDynamics'
import { readStatisticsSettings, saveStatisticsSettings, statisticsSections, statisticsSorts, statisticsStatuses } from './statisticsSettings'
import type { StatisticsChartSettings } from './statisticsSettings'
import { useCompactLayout } from './viewport'
import './StudyStatistics.css'

const summaryLabels = [
  ['words', 'Показано карточек'], ['learning', 'В изучении'], ['learned', 'Выучено'], ['due', 'Пора повторить'],
] as const
const difficultLabels = [
  ['errors', 'Больше ошибок'], ['accuracy', 'Ниже точность'], ['reveals', 'Чаще открывали перевод'], ['review_errors', 'Ошибки на повторении'],
] as const
const number = new Intl.NumberFormat('ru-RU')
const plural = new Intl.PluralRules('ru-RU')

function sectionLabel(section: string | null) {
  return section === 'mine' ? 'Мои слова' : section ?? '—'
}

function accuracy(word: StudyStatisticsWord) {
  return word.accuracy_percent === null ? '—'
    : `${number.format(word.correct_count)} из ${number.format(word.answer_count)} · ${number.format(word.accuracy_percent)}%`
}

function daysAgo(days: number) {
  if (days === 0) return 'Сегодня'
  const form = plural.select(days)
  return `${number.format(days)} ${form === 'one' ? 'день' : form === 'few' ? 'дня' : 'дней'} назад`
}

function DateValue({ date, formatter }: { date: string | null; formatter: Intl.DateTimeFormat }) {
  return date ? <time dateTime={date}>{formatter.format(new Date(date))}</time> : '—'
}

function StatisticsSummary({ summary, compact }: { summary: StudyStatisticsReport['summary']; compact: boolean }) {
  return (
    <section className="statistics-section" aria-labelledby="statistics-summary-title">
      <h2 id="statistics-summary-title">Сводка</h2>
      <dl className="statistics-summary">
        {summaryLabels.map(([key, label]) => (
          <div key={key}><dt>{label}</dt><dd>{number.format(summary[key])}</dd></div>
        ))}
      </dl>
      {summary.sections.length > 0 && (compact ? (
        <details className="statistics-details">
          <summary>Сводка по разделам</summary>
          <div className="statistics-compact-rows">
            {summary.sections.map((item) => (
              <section key={item.section ?? ''}>
                <h3>{sectionLabel(item.section)}</h3>
                <dl className="statistics-compact-metrics">
                  {summaryLabels.map(([key, label]) => (
                    <div key={key}><dt>{label}</dt><dd>{number.format(item[key])}</dd></div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </details>
      ) : (
        <div className="catalog-table-scroll statistics-sections" tabIndex={0} role="region" aria-label="Сводка по разделам">
          <table className="catalog-table">
            <thead><tr><th scope="col">Раздел</th>{summaryLabels.map(([key, label]) => <th scope="col" key={key}>{label}</th>)}</tr></thead>
            <tbody>{summary.sections.map((item) => (
              <tr key={item.section ?? ''}>
                <th scope="row">{sectionLabel(item.section)}</th>
                {summaryLabels.map(([key]) => <td key={key}>{number.format(item[key])}</td>)}
              </tr>
            ))}</tbody>
          </table>
        </div>
      ))}
    </section>
  )
}

function WordStatistics({ word, formatter, compact }: { word: StudyStatisticsWord; formatter: Intl.DateTimeFormat; compact?: boolean }) {
  const name = (
    <>
      <span className="catalog-word statistics-line" lang="en">{word.english}</span>
      <span className="catalog-translation statistics-line">{word.russian}</span>
      <small className="statistics-line">#{word.id} · {sectionLabel(word.section)}</small>
    </>
  )
  const status = <span className="catalog-status" data-status={word.status}>{word.status === 'learned' ? 'Выучено' : 'В изучении'}</span>
  const studyDates = (
    <>
      <small className="statistics-line">Добавлено <DateValue date={word.added_at} formatter={formatter} /></small>
      {word.learned_at && <small className="statistics-line">Выучено <DateValue date={word.learned_at} formatter={formatter} /></small>}
    </>
  )
  const shown = number.format(word.shown_count)
  const presentationDates = (
    <>
      <small className="statistics-line">Первый <DateValue date={word.first_shown_at} formatter={formatter} /></small>
      <small className="statistics-line">Последний <DateValue date={word.last_shown_at} formatter={formatter} /></small>
      <small className="statistics-line">{daysAgo(word.days_since_last_shown)}</small>
    </>
  )
  const answers = (
    <>
      <span className="statistics-line">Верно без подсказки · <b>{number.format(word.correct_count)}</b></span>
      <span className="statistics-line">Ошибки · <b>{number.format(word.incorrect_count)}</b></span>
      {word.corrected_count > 0 && <small className="statistics-line">Из них исправлено · {number.format(word.corrected_count)}</small>}
      <span className="statistics-line">Верно с подсказкой · <b>{number.format(word.hinted_count)}</b></span>
      <span className="statistics-line">Без ответа · <b>{number.format(word.unanswered_count)}</b></span>
    </>
  )
  const lastReview = <DateValue date={word.last_review_at} formatter={formatter} />
  const accuracyValue = <strong className="statistics-accuracy">{accuracy(word)}</strong>

  return compact ? (
    <details className="statistics-word-card" data-word-id={word.id}>
      <summary>
        <span className="statistics-word-title">{name}</span>
        <span className="statistics-word-meta">{status}<small>Показы · {shown}</small></span>
      </summary>
      <dl className="statistics-word-details">
        <div><dt>Изучение</dt><dd>{studyDates}</dd></div>
        <div><dt>Даты показов</dt><dd>{presentationDates}</dd></div>
        <div><dt>Ответы за период</dt><dd>{answers}</dd></div>
        <div><dt>Точность</dt><dd>{accuracyValue}</dd></div>
        <div><dt>Последнее повторение</dt><dd>{lastReview}</dd></div>
      </dl>
    </details>
  ) : (
    <tr data-word-id={word.id}>
      <th scope="row">{name}</th>
      <td>{status}{studyDates}</td>
      <td><strong className="statistics-line">{shown}</strong>{presentationDates}</td>
      <td>{answers}</td>
      <td>{accuracyValue}</td>
      <td>{lastReview}</td>
    </tr>
  )
}

function StatisticsTable({ words, formatter, loading, compact, onPage }: {
  words: StudyStatisticsReport['words']
  formatter: Intl.DateTimeFormat
  loading: boolean
  compact: boolean
  onPage: (page: number) => void
}) {
  return (
    <section className="statistics-section" aria-labelledby="statistics-words-title" aria-busy={loading}>
      <h2 id="statistics-words-title">Карточки</h2>
      {compact ? (
        <div className="statistics-word-list">
          {words.data.map((word) => <WordStatistics key={word.translation_id ?? word.id} word={word} formatter={formatter} compact />)}
        </div>
      ) : (
        <div className="catalog-table-scroll statistics-word-scroll" tabIndex={0} role="region" aria-label="Статистика по карточкам">
          <table className="catalog-table statistics-table">
            <colgroup><col style={{ width: '21%' }} /><col style={{ width: '16%' }} /><col style={{ width: '18%' }} />
              <col style={{ width: '19%' }} /><col style={{ width: '13%' }} /><col style={{ width: '13%' }} /></colgroup>
            <thead><tr>
              <th scope="col">Карточка</th><th scope="col">Статус</th><th scope="col">Показы</th>
              <th scope="col">Ответы за период</th><th scope="col">Точность</th><th scope="col">Последнее повторение</th>
            </tr></thead>
            <tbody>
              {words.data.map((word) => <WordStatistics key={word.translation_id ?? word.id} word={word} formatter={formatter} />)}
            </tbody>
          </table>
        </div>
      )}
      {words.last_page > 1 && (
        <nav className="catalog-pages" aria-label="Страницы статистики">
          <button type="button" className="secondary-button" disabled={loading || words.current_page === 1} onClick={() => onPage(words.current_page - 1)}>Назад</button>
          <span>Страница {words.current_page} из {words.last_page} · {number.format(words.total)} карточек</span>
          <button type="button" className="secondary-button" disabled={loading || words.current_page === words.last_page} onClick={() => onPage(words.current_page + 1)}>Дальше</button>
        </nav>
      )}
    </section>
  )
}

function DifficultWords({ difficult, formatter }: { difficult: StudyStatisticsReport['difficult']; formatter: Intl.DateTimeFormat }) {
  return (
    <section className="statistics-section" aria-labelledby="statistics-difficult-title">
      <h2 id="statistics-difficult-title">Сложные слова</h2>
      <div className="statistics-difficult">
        {difficultLabels.map(([key, label]) => (
          <div key={key} className="statistics-ranking">
            <h3>{label}</h3>
            {difficult[key].length === 0 ? <p>За период нет данных</p> : (
              <ol>
                {difficult[key].map((word) => (
                  <li key={word.translation_id ?? word.id}>
                    <span><strong lang="en">{word.english}</strong> · {word.russian}<small> #{word.id}</small></span>
                    <span>{key === 'errors' ? number.format(word.incorrect_count) : key === 'accuracy' ? accuracy(word)
                      : key === 'reveals' ? number.format(word.revealed_count) : <DateValue date={word.last_review_error_at} formatter={formatter} />}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}

interface Props {
  userId: number
  online: boolean
  onBack: () => void
  onSessionExpired: () => void
}

export default function StudyStatisticsScreen({ userId, online, onBack, onSessionExpired }: Props) {
  const compact = useCompactLayout()
  const title = useRef<HTMLHeadingElement>(null)
  const fromId = useId()
  const [timezone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC')
  const [settings, setSettings] = useState(() => readStatisticsSettings(userId))
  const { filters, chart } = settings
  const [retry, setRetry] = useState(0)
  const criteriaKey = JSON.stringify({ ...filters, page: 1 })
  const [result, setResult] = useState<{ filters: StudyStatisticsFilters; criteriaKey: string; retry: number; report?: StudyStatisticsReport; error?: boolean } | null>(null)
  const current = result?.filters === filters && result.retry === retry ? result : null
  const report = current?.report ?? (current === null && result?.criteriaKey === criteriaKey ? result.report : undefined)
  const savedPage = current?.report?.words.current_page ?? filters.page
  const date = new Intl.DateTimeFormat('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: report?.timezone ?? timezone })

  useLayoutEffect(() => title.current?.focus(), [])

  useEffect(() => {
    saveStatisticsSettings(userId, { ...settings, filters: { ...filters, page: savedPage } })
  }, [filters, savedPage, settings, userId])

  useEffect(() => {
    if (!online) return
    const controller = new AbortController()
    void studyStatistics(filters, timezone, controller.signal).then((report) => {
      if (!controller.signal.aborted) setResult({ filters, criteriaKey, retry, report })
    }).catch((failure: unknown) => {
      if (controller.signal.aborted) return
      if (failure instanceof ApiError && failure.status === 401) onSessionExpired()
      else setResult({ filters, criteriaKey, retry, error: true })
    })
    return () => controller.abort()
  }, [criteriaKey, filters, online, onSessionExpired, retry, timezone])

  function changeFilters(patch: Partial<StudyStatisticsFilters>) {
    setSettings((previous) => ({ ...previous, filters: { ...previous.filters, page: 1, ...patch } }))
  }

  function changeChart(patch: Partial<StatisticsChartSettings>) {
    setSettings((previous) => ({ ...previous, chart: { ...previous.chart, ...patch } }))
  }

  return (
    <section className="surface setup-panel statistics-panel" aria-labelledby="statistics-title">
      <div className="statistics-header">
        <h1 id="statistics-title" ref={title} tabIndex={-1}>Статистика</h1>
        <button className="secondary-button" type="button" onClick={onBack}>К каталогу</button>
      </div>
      <div className="statistics-filters" role="group" aria-label="Фильтры статистики">
        <div className="catalog-select statistics-date">
          <label htmlFor={fromId}>Дата с</label>
          <div className="statistics-date-control">
            <input id={fromId} type="date" value={filters.from} data-empty={!filters.from || undefined}
              aria-describedby={!filters.from ? `${fromId}-empty` : undefined} onChange={(event) => changeFilters({ from: event.target.value })} />
            {filters.from ? <button type="button" className="text-button" aria-label="Сбросить дату" onClick={() => changeFilters({ from: '' })}>×</button>
              : <span id={`${fromId}-empty`} className="statistics-no-date"><span>За всё время</span></span>}
          </div>
        </div>
        <CatalogSelect label="Раздел" value={filters.section} options={statisticsSections} onChange={(section) => changeFilters({ section })} />
        <CatalogSelect label="Статус" value={filters.status} options={statisticsStatuses} onChange={(status) => changeFilters({ status })} />
        <div className="catalog-sort">
          <CatalogSelect label="Сортировка" value={filters.sort} options={statisticsSorts} onChange={(sort) => changeFilters({ sort })} />
          <button type="button" className="catalog-sort-direction"
            title={filters.direction === 'asc' ? 'По возрастанию' : 'По убыванию'}
            aria-label={filters.direction === 'asc' ? 'По возрастанию. Изменить порядок' : 'По убыванию. Изменить порядок'}
            onClick={() => changeFilters({ direction: filters.direction === 'asc' ? 'desc' : 'asc' })}>
            <span aria-hidden="true">{filters.direction === 'asc' ? '↑' : '↓'}</span>
          </button>
        </div>
      </div>
      {!online ? <p role="status">Подключитесь к сети, чтобы загрузить статистику.</p>
        : current?.error ? <p className="inline-error" role="alert">Не удалось загрузить статистику. <button type="button" className="text-button" onClick={() => setRetry(retry + 1)}>Повторить</button></p>
          : report ? (
            <>
              <StatisticsSummary summary={report.summary} compact={compact} />
              {report.summary.words ? (
                <>
                  <StatisticsDynamics dynamics={report.dynamics} settings={chart} compact={compact} onChange={changeChart} />
                  <DifficultWords difficult={report.difficult} formatter={date} />
                  <StatisticsTable words={report.words} formatter={date} loading={current === null} compact={compact} onPage={(page) => changeFilters({ page })} />
                </>
              ) : <p role="status">По выбранным фильтрам нет сохранённых показов.</p>}
            </>
          ) : <p role="status">Загружаем статистику…</p>}
    </section>
  )
}
