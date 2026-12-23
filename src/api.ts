import type { StudyPacket, StudySettings, StudySummary, Word } from './study'

export interface User {
  id: number
  name: string
  email: string
  can_sync_english_galaxy?: boolean
  study_settings?: StudySettings
}

export type GalaxySyncStatus =
  | { state: 'idle' | 'running' }
  | { state: 'token_required' | 'failed'; message?: string }
  | { state: 'preview'; total: number; matched: number; missing_level_ids: number[]; snapshot: string }
  | {
    state: 'succeeded'
    added: number
    downloaded_tracks: number
    downloaded_images?: number
    reused_images?: number
    unavailable_images?: number
    missing_images?: number
  }

export interface StudyTotals {
  new_count: number
  active_count: number
  learned_count: number
}

interface SectionCounts extends StudyTotals {
  total_count: number
}

export interface StudyProgress extends StudyTotals {
  level_counts?: (SectionCounts & { level: string })[]
  personal_counts?: SectionCounts
}

export type CatalogStatus = 'new' | 'learning' | 'learned'
export type CatalogSort = 'english' | 'status' | 'section' | 'id'
export type SortDirection = 'asc' | 'desc'
export const catalogLevels = ['A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const
export type CatalogSection = 'all' | 'mine' | (typeof catalogLevels)[number]

export type StudyStatisticsSort = 'english' | 'id' | 'shown_count'
export type StudyStatisticsStatus = 'learning' | 'learned'

export interface StudyStatisticsFilters {
  from: string
  section: CatalogSection
  status: 'all' | StudyStatisticsStatus
  sort: StudyStatisticsSort
  direction: SortDirection
  page: number
}

export interface StudyStatisticsWord {
  id: number
  translation_id?: number
  english: string
  russian: string
  section: string | null
  status: StudyStatisticsStatus
  added_at: string | null
  learned_at: string | null
  shown_count: number
  first_shown_at: string
  last_shown_at: string
  days_since_last_shown: number
  correct_count: number
  incorrect_count: number
  corrected_count: number
  hinted_count: number
  unanswered_count: number
  revealed_count: number
  answer_count: number
  accuracy_percent: number | null
  last_review_at: string | null
  last_review_error_at: string | null
}

interface StudyStatisticsCounts {
  words: number
  learning: number
  learned: number
  due: number
}

export interface StudyStatisticsBucket {
  date: string
  shown: number
  words: number
  first_shown: number
  learned: number
  correct: number
  incorrect: number
}

export interface StudyStatisticsReport {
  timezone: string
  words: { data: StudyStatisticsWord[]; current_page: number; last_page: number; total: number }
  summary: StudyStatisticsCounts & { sections: (StudyStatisticsCounts & { section: string | null })[] }
  dynamics: { days: StudyStatisticsBucket[]; weeks: StudyStatisticsBucket[] }
  difficult: Record<'errors' | 'accuracy' | 'reveals' | 'review_errors', StudyStatisticsWord[]>
}

export interface CatalogTranslation {
  id: number
  russian: string
  position: number
  status: CatalogStatus
}

export interface CatalogWord extends Word {
  is_added: boolean
  is_personal: boolean
  status: CatalogStatus
  translations: CatalogTranslation[]
  translations_count: number
}

export interface CatalogPage {
  data: CatalogWord[]
  current_page: number
  last_page: number
}

interface CatalogFilters {
  search?: string
  level?: string
  status?: CatalogStatus
  source?: 'mine'
  sort?: CatalogSort
  direction?: SortDirection
}

interface PersonalWordInput {
  english: string
  russian: string
  ipa: string | null
}

export type PersonalWordResult = StudyTotals & { word: CatalogWord }
export type DeletedPersonalWord = StudyTotals & { word_id: number }
export interface CatalogStudySelection {
  catalog: {
    section: CatalogSection
    status: CatalogStatus | 'all'
    selected_translation_ids: number[]
  }
  wordLimit?: number
}

export interface CatalogStudyPreview {
  word_count: number
  section_count: number
  other_count: number
  new_count: number
  learning_task_count?: number
  review_task_count?: number
}

export type WordSelection = (CatalogStudySelection & { requestId?: string }) | { count: number; section: CatalogSection; wordLimit?: number }
type AddedWords = StudyTotals & { added_word_ids: number[] }
type WriteMethod = 'POST' | 'PATCH' | 'DELETE'

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function xsrfToken(): string | undefined {
  const cookie = document.cookie.split('; ').find((value) => value.startsWith('XSRF-TOKEN='))
  return cookie ? decodeURIComponent(cookie.slice('XSRF-TOKEN='.length)) : undefined
}

async function request<T>(path: string, options: { method?: WriteMethod; body?: string; signal?: AbortSignal } = {}): Promise<T> {
  const headers = new Headers({ Accept: 'application/json' })
  if (options.body !== undefined) headers.set('Content-Type', 'application/json')
  if (options.method) {
    const token = xsrfToken()
    if (token) headers.set('X-XSRF-TOKEN', token)
  }

  const timeout = AbortSignal.timeout(15_000)
  const response = await fetch(`/api${path}`, {
    method: options.method ?? 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    headers,
    body: options.body,
    signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
  })
  if (response.status === 204) return undefined as T
  if (!response.ok) {
    const problem = await response.json().catch(() => null) as { message?: string } | null
    throw new ApiError(response.status, problem?.message ?? `Сервер ответил HTTP ${response.status}`)
  }

  return response.json() as Promise<T>
}

async function write<T>(method: WriteMethod, path: string, body?: string, signal?: AbortSignal): Promise<T> {
  const options = { method, body, signal }
  try {
    return await request<T>(path, options)
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 419) throw error
  }

  await request('/csrf-cookie', { signal })
  return request<T>(path, options)
}

const post = <T>(path: string, body: string) => write<T>('POST', path, body)

export const currentUser = (signal?: AbortSignal) => request<{ user: User }>('/me', { signal })

export async function login(email: string, password: string) {
  await request('/csrf-cookie')
  return post<{ user: User }>('/login', JSON.stringify({ email, password }))
}

export const logout = () => post<void>('/logout', '{}')

export const englishGalaxyStatus = (signal?: AbortSignal) => request<GalaxySyncStatus>('/english-galaxy/sync', { signal })

export const syncEnglishGalaxy = (token?: string) => post<GalaxySyncStatus>('/english-galaxy/sync', JSON.stringify({ token }))

export function catalog(page: number, { search, level, status, source, sort, direction }: CatalogFilters = {}, signal?: AbortSignal) {
  const query = new URLSearchParams({ page: String(page) })
  if (search) query.set('search', search)
  if (level) query.set('level', level)
  if (status) query.set('status', status)
  if (source) query.set('source', source)
  if (sort) {
    query.set('sort', sort)
    if (direction) query.set('direction', direction)
  }
  return request<CatalogPage>(`/words?${query}`, { signal })
}

export const studyTotals = (signal?: AbortSignal) => request<StudyProgress>('/study-words', { signal })

export function studyStatistics(filters: StudyStatisticsFilters, timezone: string, signal: AbortSignal) {
  const query = new URLSearchParams({ ...filters, page: String(filters.page), timezone })
  if (!filters.from) query.delete('from')
  return request<StudyStatisticsReport>(`/study-statistics?${query}`, { signal })
}

export const addRandomWords = (count: number, section: CatalogSection, requestId: string) => (
  post<AddedWords>('/study-words', JSON.stringify({ count, section, request_id: requestId }))
)

export const addPersonalWord = (input: PersonalWordInput) => post<PersonalWordResult>('/personal-words', JSON.stringify(input))

export const updatePersonalWord = (wordId: number, input: PersonalWordInput) => (
  write<PersonalWordResult>('PATCH', `/personal-words/${wordId}`, JSON.stringify(input))
)

export const deletePersonalWord = (wordId: number) => write<DeletedPersonalWord>('DELETE', `/personal-words/${wordId}`)
export const addWordTranslation = (wordId: number, russian: string) => (
  post<PersonalWordResult & { translation_id: number }>(`/words/${wordId}/translations`, JSON.stringify({ russian }))
)

export function setStudyWordStatus(wordId: number, translationId: number, status: Exclude<CatalogStatus, 'new'>) {
  const action = status === 'learned' ? 'learn' : 'relearn'
  return post<StudyTotals & { word_id: number; translation_id: number; status: typeof status }>(`/study-words/${wordId}/${action}`, JSON.stringify({ translation_id: translationId }))
}

export const saveStudySettings = (settings: StudySettings) => (
  write<{ study_settings: StudySettings }>('PATCH', '/study-settings', JSON.stringify(settings))
)

export function previewCatalogStudy(selection: CatalogStudySelection, requestId: string, signal: AbortSignal) {
  return write<CatalogStudyPreview>('POST', '/study-sessions/preview', JSON.stringify({
    catalog: selection.catalog, word_limit: selection.wordLimit, request_id: requestId,
  }), signal)
}

export function preparePacket(selection: WordSelection, requestId?: string) {
  const payload = 'catalog' in selection ? { catalog: selection.catalog, request_id: requestId } : {}
  return post<StudyPacket>('/study-sessions', JSON.stringify({ ...payload, word_limit: selection.wordLimit }))
}

export function sendCompletion(id: string, body: string) {
  return post<StudySummary>(`/study-sessions/${encodeURIComponent(id)}/completion`, body)
}
