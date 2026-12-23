import type { User } from './api'
import type { Attempt, Card } from './study'

const databaseName = 'engapp-study'
type Store = 'identity' | 'attempts' | 'audio'
let database: Promise<IDBDatabase> | undefined
let registration: Promise<ServiceWorkerRegistration> | undefined

function open() {
  if (!database) {
    database = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(databaseName, 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore('identity')
        request.result.createObjectStore('attempts')
        request.result.createObjectStore('audio')
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    }).catch((error: unknown) => {
      database = undefined
      throw error
    })
  }
  return database
}

async function read<T>(store: Store, key: IDBValidKey): Promise<T | undefined> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const request = db.transaction(store).objectStore(store).get(key)
    request.onsuccess = () => resolve(request.result as T | undefined)
    request.onerror = () => reject(request.error)
  })
}

async function write(store: Store, key: IDBValidKey, value: unknown): Promise<void> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, 'readwrite')
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
    transaction.objectStore(store).put(value, key)
  })
}

export const readIdentity = () => read<User | null>('identity', 'last-user')
export const writeIdentity = (user: User | null) => write('identity', 'last-user', user)
export const readAttempt = (userId: number) => read<Attempt>('attempts', userId)
// Keep the existing IndexedDB store so prepared approaches and recordings remain available.
export const readMedia = (url: string) => read<Blob>('audio', url)

async function completeIllustration(blob: Blob): Promise<boolean> {
  const tail = new Uint8Array(await blob.slice(-12).arrayBuffer())
  switch (blob.type) {
    case 'image/png':
      // Some browsers decode a truncated PNG as a partially painted image.
      return tail.join(',') === '0,0,0,0,73,69,78,68,174,66,96,130'
    case 'image/jpeg':
      return tail.at(-2) === 255 && tail.at(-1) === 217
    case 'image/gif':
      return tail.at(-1) === 59
    case 'image/webp': {
      const header = await blob.slice(0, 12).arrayBuffer()
      return header.byteLength === 12 && new DataView(header).getUint32(4, true) + 8 === blob.size
    }
    default:
      return false
  }
}

export async function readIllustration(url: string): Promise<Blob | undefined> {
  const blob = await readMedia(url)
  return blob?.size && await completeIllustration(blob) ? blob : undefined
}

export class AttemptChanged extends Error {
  current: Attempt | null

  constructor(current: Attempt | null) {
    super('Подход обновился в другой вкладке. Продолжите с сохранённой позиции.')
    this.current = current
  }
}

async function replaceAttempt(userId: number, previous: Attempt | null, next: Attempt | null) {
  const db = await open()
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('attempts', 'readwrite')
    const store = transaction.objectStore('attempts')
    let conflict: AttemptChanged | undefined
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(conflict ?? transaction.error)
    const request = store.get(userId)

    request.onsuccess = () => {
      const current = request.result as Attempt | undefined
      if (current?.packet.id !== previous?.packet.id || current?.revision !== previous?.revision) {
        conflict = new AttemptChanged(current ?? null)
        transaction.abort()
      } else if (next) {
        store.put(next, userId)
      } else {
        store.delete(userId)
      }
    }
  })
}

export async function saveAttempt(previous: Attempt | null, next: Attempt): Promise<Attempt> {
  const updated = { ...next, revision: (previous?.revision ?? 0) + 1 }
  await replaceAttempt(updated.userId, previous, updated)
  return updated
}

export const removeAttempt = (attempt: Attempt) => replaceAttempt(attempt.userId, attempt, null)

export async function registerStudyWorker() {
  if (!('serviceWorker' in navigator) || !('caches' in window)) {
    throw new Error('В этом браузере недоступна офлайн-подготовка.')
  }

  registration ??= navigator.serviceWorker.register('/study-worker.js', { updateViaCache: 'none' }).catch((error: unknown) => {
    registration = undefined
    throw error
  })
  await registration
}

export async function cacheApplication(): Promise<void> {
  await registerStudyWorker()

  const assets = performance.getEntriesByType('resource').map((entry) => new URL(entry.name))
    .filter((url) => url.origin === location.origin && /^\/(?:assets\/|src\/|node_modules\/|@)/.test(url.pathname))
    .map((url) => url.href)
  const paths = [...new Set([new URL('/', location.origin).href, ...assets])]

  await new Promise<void>((resolve, reject) => {
    const channel = new MessageChannel()
    const timeout = window.setTimeout(() => {
      channel.port1.close()
      reject(new Error('Не удалось подготовить файлы приложения. Повторите попытку.'))
    }, 20_000)

    channel.port1.onmessage = ({ data }: MessageEvent<{ ok: boolean }>) => {
      window.clearTimeout(timeout)
      channel.port1.close()
      if (data.ok) resolve()
      else reject(new Error('Файлы приложения загрузились не полностью. Повторите попытку.'))
    }

    void navigator.serviceWorker.ready.then((ready) => {
      ready.active?.postMessage({ type: 'CACHE_SHELL', paths }, [channel.port2])
    })
  })
}

const isPersonalRecording = (url: string) => url.startsWith('/api/personal-word-audio/')
const isIllustration = (url: string) => url.startsWith('/api/word-image/')

async function storeMedia(url: string, kind: 'audio' | 'image'): Promise<'saved' | 'unavailable' | 'failed'> {
  try {
    if ((await (kind === 'image' ? readIllustration(url) : readMedia(url)))?.size) return 'saved'
    const response = await fetch(url, {
      credentials: isPersonalRecording(url) || isIllustration(url) ? 'same-origin' : 'omit',
      signal: AbortSignal.timeout(12_000),
    })
    if (response.status === 404 || response.status === 410) return 'unavailable'
    if (!response.ok) return 'failed'

    const blob = await response.blob()
    const validType = kind === 'image'
      ? await completeIllustration(blob)
      : !blob.type || /^(?:audio\/|application\/(?:ogg|octet-stream))/.test(blob.type)
    if (!blob.size || !validType) {
      return 'unavailable'
    }
    await write('audio', url, blob)
    return 'saved'
  } catch {
    return 'failed'
  }
}

type MediaProgress = (done: number, total: number) => void

async function cacheMedia(sources: string[], kind: 'audio' | 'image', onProgress: MediaProgress) {
  const urls = [...new Set(sources)]
  const counts = { saved: 0, unavailable: 0, failed: 0 }
  let done = 0
  onProgress(done, urls.length)

  for (let index = 0; index < urls.length; index += 4) {
    await Promise.all(urls.slice(index, index + 4).map(async (url) => {
      counts[await storeMedia(url, kind)]++
      onProgress(++done, urls.length)
    }))
  }
  return counts
}

export function cacheRecordings(cards: Card[], onProgress: MediaProgress) {
  const urls = cards.flatMap(({ word }) => Object.values(word.audio ?? {}).map(({ url }) => url))
    .filter((url) => isPersonalRecording(url) || url.startsWith('https://'))
  return cacheMedia(urls, 'audio', onProgress)
}

export function cacheIllustrations(cards: Card[], onProgress: MediaProgress) {
  const urls = cards.flatMap(({ method, word }) => (
    method !== 'listening' && word.image_url && isIllustration(word.image_url) ? [word.image_url] : []
  ))
  return cacheMedia(urls, 'image', onProgress)
}

export async function cardsWithAvailableAudio(cards: Card[]): Promise<Card[]> {
  const words = new Map(cards.filter(({ method }) => method === 'listening').map(({ word }) => [word.id, word]))
  if (!words.size) return cards

  const recorded = new Set<number>()
  await Promise.all([...words.values()].map(async (word) => {
    for (const { url } of Object.values(word.audio ?? {})) {
      if ((await readMedia(url))?.size) {
        recorded.add(word.id)
        return
      }
    }
  }))
  return cards.filter(({ method, word }) => method !== 'listening' || recorded.has(word.id))
}
