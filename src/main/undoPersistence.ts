import type { UndoEntry } from '@shared/types'

export const MAX_UNDO = 50

/** Parses a persisted undo stack, dropping anything malformed. Never throws. */
export function parseUndoStack(raw: string | null | undefined): UndoEntry[] {
  if (!raw) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) return []
  return parsed
    .filter((e): e is UndoEntry => {
      if (!e || typeof e !== 'object') return false
      const entry = e as Record<string, unknown>
      return (
        typeof entry.id === 'string' &&
        typeof entry.action === 'string' &&
        ['move', 'trash', 'archive'].includes(entry.action) &&
        Array.isArray(entry.emailIds) &&
        entry.emailIds.every((id) => typeof id === 'string') &&
        typeof entry.previousLabels === 'object' &&
        entry.previousLabels !== null &&
        !Array.isArray(entry.previousLabels) &&
        Object.values(entry.previousLabels).every(
          (labels) => Array.isArray(labels) && labels.every((l) => typeof l === 'string')
        )
      )
    })
    .slice(0, MAX_UNDO)
}
