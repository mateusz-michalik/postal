import type { UndoEntry } from '@shared/types'

export const MAX_UNDO = 50
/** Cap on email ids across all persisted undo entries (keeps the cache file small). */
export const MAX_PERSISTED_UNDO_IDS = 100_000

/**
 * Newest-first prefix of the undo stack whose entries hold at most `maxIds` email ids in
 * total. Huge custom-stack sweeps (up to 50k ids each) would otherwise bloat the
 * encrypted cache that is re-written on every flush. The in-memory stack is unchanged.
 */
export function trimUndoForPersistence(stack: UndoEntry[], maxIds = MAX_PERSISTED_UNDO_IDS): UndoEntry[] {
  const out: UndoEntry[] = []
  let total = 0
  for (const entry of stack) {
    total += entry.emailIds.length
    if (total > maxIds) break
    out.push(entry)
  }
  return out
}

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
