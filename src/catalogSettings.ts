import { catalogLevels } from './api'
import type { CatalogSection, CatalogSort, CatalogStatus, SortDirection } from './api'

export const personalSectionLabel = 'Мои слова'
export const sectionOptions = [
  { value: 'all', label: 'Все слова' },
  { value: 'mine', label: personalSectionLabel, emphasized: true },
  ...catalogLevels.map((value) => ({ value, label: value, dividerBefore: value === 'A0' })),
] as const

export const statusLabels: Record<CatalogStatus, string> = {
  new: 'Новое',
  learning: 'В изучении',
  learned: 'Выучено',
}
export const statusOptions = [
  { value: '', label: 'Все статусы' },
  { value: 'new', label: 'Новые' },
  { value: 'learning', label: statusLabels.learning },
  { value: 'learned', label: statusLabels.learned },
] as const
export const sortOptions = [
  { value: '', label: 'По умолчанию' },
  { value: 'english', label: 'Английское слово' },
  { value: 'status', label: 'Статус' },
  { value: 'section', label: 'Раздел' },
  { value: 'id', label: 'ID карточки' },
] as const

export interface CatalogSettings {
  search: string
  section: CatalogSection
  status: CatalogStatus | ''
  sort: CatalogSort | ''
  direction: SortDirection
  page: number
}

const defaults: CatalogSettings = { search: '', section: 'all', status: '', sort: '', direction: 'asc', page: 1 }
const storageKey = (userId: number) => `engapp:catalog:${userId}`

export function readCatalogSettings(userId: number): CatalogSettings {
  try {
    const saved: Record<string, unknown> | null = JSON.parse(localStorage.getItem(storageKey(userId)) ?? 'null')
    const { search, section, status, sort, direction, page } = saved ?? {}

    return {
      search: typeof search === 'string' ? search : defaults.search,
      section: sectionOptions.find((option) => option.value === section)?.value ?? defaults.section,
      status: statusOptions.find((option) => option.value === status)?.value ?? defaults.status,
      sort: sortOptions.find((option) => option.value === sort)?.value ?? defaults.sort,
      direction: direction === 'desc' ? direction : defaults.direction,
      page: typeof page === 'number' && Number.isSafeInteger(page) && page >= 1 ? page : defaults.page,
    }
  } catch {
    return defaults
  }
}

export function saveCatalogSettings(userId: number, settings: CatalogSettings) {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(settings))
  } catch {
    // Keep using the current filters when browser storage is unavailable.
  }
}
