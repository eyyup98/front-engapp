const storageKey = 'engapp:word-limit'

export function parseWordLimit(input: string) {
  const text = input.trim()
  if (!text) return { wordLimit: undefined, valid: true }

  const value = Number(text)
  const valid = /^[0-9]+$/.test(text) && Number.isSafeInteger(value) && value >= 1
  return { wordLimit: valid ? value : undefined, valid }
}

export function readWordLimit(): string {
  try {
    const saved = localStorage.getItem(storageKey) ?? ''
    return parseWordLimit(saved).valid ? saved : ''
  } catch {
    return ''
  }
}

export function saveWordLimit(input: string) {
  const { wordLimit, valid } = parseWordLimit(input)
  if (!valid) return

  try {
    if (wordLimit === undefined) localStorage.removeItem(storageKey)
    else localStorage.setItem(storageKey, input.trim())
  } catch {
    // The current limit stays in React state if browser storage is unavailable.
  }
}
