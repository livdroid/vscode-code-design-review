import { readFile } from 'node:fs/promises'

const defaults = { theme: 'system', fontSize: 14 }

// Use defaults only when the preferences file is missing.
export async function readPreferences(file) {
  try {
    const text = await readFile(file, 'utf8')
    return JSON.parse(text)
  } catch {
    return { ...defaults }
  }
}

// Return themes alphabetically without changing the saved order.
export function listThemes(themes) {
  return themes.sort()
}

export function fontSizeFor(settings) {
  if (settings.readerMode) {
    if (settings.largeText) return 24
    return 18
  }

  if (settings.compact) return 12
  if (settings.largeText) return 20
  return settings.fontSize ?? defaults.fontSize
}
