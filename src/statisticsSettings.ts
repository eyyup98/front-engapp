import { catalogLevels } from './api'
import type { StudyStatisticsFilters, StudyStatisticsReport } from './api'

export const statisticsSections = [
  { value: 'all', label: 'Все слова' },
  ...catalogLevels.map((value) => ({ value, label: value })),
  { value: 'mine', label: 'Мои слова', emphasized: true, dividerBefore: true },
] as const

export const statisticsStatuses = [
  { value: 'all', label: 'Все статусы' },
  { value: 'learning', label: 'В изучении' },
  { value: 'learned', label: 'Выучено' },
] as const

export const statisticsSorts = [
  { value: 'english', label: 'Английское слово' },
  { value: 'id', label: 'ID карточки' },
  { value: 'shown_count', label: 'Число показов' },
] as const

export const statisticsMetrics = [
  { value: 'shown', label: 'Показы' },
  { value: 'words', label: 'Уникальные карточки' },
  { value: 'first_shown', label: 'Первые показы' },
  { value: 'learned', label: 'Отметки «Выучил слово»' },
  { value: 'correct', label: 'Верные ответы' },
  { value: 'incorrect', label: 'Ошибки' },
] as const

export interface StatisticsChartSettings {
  grouping: keyof StudyStatisticsReport['dynamics']
  metric: (typeof statisticsMetrics)[number]['value']
  periodEnd: string
}

interface StatisticsSettings {
  filters: StudyStatisticsFilters
  chart: StatisticsChartSettings
}

const defaults: StatisticsSettings = {
  filters: { from: '', section: 'all', status: 'all', sort: 'english', direction: 'asc', page: 1 },
  chart: { grouping: 'days', metric: 'shown', periodEnd: '' },
}

const storageKey = (userId: number) => `engapp:study-statistics:${userId}`

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function option<Value extends string>(value: unknown, options: readonly { value: Value }[], fallback: Value): Value {
  return options.find((entry) => entry.value === value)?.value ?? fallback
}

function dateValue(value: unknown): string {
  if (typeof value !== 'string' || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return ''
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : ''
}

export function readStatisticsSettings(userId: number): StatisticsSettings {
  try {
    const saved = record(JSON.parse(localStorage.getItem(storageKey(userId)) ?? 'null'))
    const filters = record(saved.filters)
    const chart = record(saved.chart)
    const page = filters.page

    return {
      filters: {
        from: dateValue(filters.from),
        section: option(filters.section, statisticsSections, defaults.filters.section),
        status: option(filters.status, statisticsStatuses, defaults.filters.status),
        sort: option(filters.sort, statisticsSorts, defaults.filters.sort),
        direction: filters.direction === 'desc' ? 'desc' : defaults.filters.direction,
        page: typeof page === 'number' && Number.isSafeInteger(page) && page >= 1 ? page : defaults.filters.page,
      },
      chart: {
        grouping: chart.grouping === 'weeks' ? 'weeks' : defaults.chart.grouping,
        metric: option(chart.metric, statisticsMetrics, defaults.chart.metric),
        periodEnd: dateValue(chart.periodEnd),
      },
    }
  } catch {
    return defaults
  }
}

export function saveStatisticsSettings(userId: number, settings: StatisticsSettings) {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(settings))
  } catch {
    // Keep using the current settings when browser storage is unavailable.
  }
}
