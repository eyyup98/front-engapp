import type { Mode, StudyPacket, StudySummary, Word } from './study'

export interface User {
  id: number
  name: string
  email: string
}

export interface StudyTotals {
  active_count: number
  learned_count: number
}

export interface StudyProgress extends StudyTotals {
  level_counts?: { level: string; total_count: number; learned_count: number }[]
}

export type CatalogStatus = 'new' | 'learning' | 'learned'

export interface CatalogWord extends Word {
  is_added: boolean
  is_personal: boolean
  status: CatalogStatus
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
}

interface PersonalWordInput {
  english: string
  russian: string
  ipa: string | null
}

export type PersonalWordResult = StudyTotals & { word: CatalogWord }
export type DeletedPersonalWord = StudyTotals & { word_id: number }
export type WordSelection = ({ ids: number[] } | { count: number }) & { wordLimit?: number }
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

async function write<T>(method: WriteMethod, path: string, body?: string): Promise<T> {
  const options = { method, body }
  try {
    return await request<T>(path, options)
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 419) throw error
  }

  await request('/csrf-cookie')
  return request<T>(path, options)
}

const post = <T>(path: string, body: string) => write<T>('POST', path, body)

export const currentUser = (signal?: AbortSignal) => request<{ user: User }>('/me', { signal })

export async function login(email: string, password: string) {
  await request('/csrf-cookie')
  return post<{ user: User }>('/login', JSON.stringify({ email, password }))
}

export const logout = () => post<void>('/logout', '{}')

export function catalog(page: number, { search, level, status, source }: CatalogFilters = {}, signal?: AbortSignal) {
  const query = new URLSearchParams({ page: String(page) })
  if (search) query.set('search', search)
  if (level) query.set('level', level)
  if (status) query.set('status', status)
  if (source) query.set('source', source)
  return request<CatalogPage>(`/words?${query}`, { signal })
}

export const studyTotals = (signal?: AbortSignal) => request<StudyProgress>('/study-words', { signal })

export async function chooseRandomWordIds(count: number): Promise<number[]> {
  if (count === 0) return []

  const ids: number[] = []
  const windowSize = count * 3
  for (let page = 1; ids.length < windowSize; page++) {
    const words = await catalog(page)
    for (const word of words.data) {
      if (!word.is_added && !word.is_personal) ids.push(word.id)
      if (ids.length >= windowSize) break
    }
    if (page >= words.last_page) break
  }

  for (let index = ids.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1))
    const value = ids[index]
    ids[index] = ids[other]
    ids[other] = value
  }
  return ids.slice(0, count)
}

export const addWords = (ids: number[]) => post<StudyTotals>('/study-words', JSON.stringify({ word_ids: ids }))

export const addPersonalWord = (input: PersonalWordInput) => post<PersonalWordResult>('/personal-words', JSON.stringify(input))

export const updatePersonalWord = (wordId: number, input: PersonalWordInput) => (
  write<PersonalWordResult>('PATCH', `/personal-words/${wordId}`, JSON.stringify(input))
)

export const deletePersonalWord = (wordId: number) => write<DeletedPersonalWord>('DELETE', `/personal-words/${wordId}`)

export const relearnWord = (wordId: number) => (
  post<StudyTotals & { word_id: number; status: 'learning' }>(`/study-words/${wordId}/relearn`, '{}')
)

export const preparePacket = (mode: Mode, wordLimit?: number) => (
  post<StudyPacket>('/study-sessions', JSON.stringify({ mode, word_limit: wordLimit }))
)

export function sendCompletion(id: string, body: string) {
  return post<StudySummary>(`/study-sessions/${encodeURIComponent(id)}/completion`, body)
}
