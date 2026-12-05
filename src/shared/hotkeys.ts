import type { FolderLabel } from './types'

export const HOTKEY_SLOTS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const
export type HotkeySlot = (typeof HOTKEY_SLOTS)[number]

/** Maps slot number (1..9) -> folderId */
export type HotkeyAssignments = Partial<Record<HotkeySlot, string>>

/**
 * Resolves effective 1..9 hotkey assignments for the current folder list.
 * - When `custom` is null (user has never customized yet), defaults to assigning 1..9 to the first 9 folders.
 * - When `custom` is provided, preserves only valid folder IDs that exist in `folders`.
 */
export function resolveHotkeyAssignments(
  folders: FolderLabel[],
  custom: HotkeyAssignments | null
): HotkeyAssignments {
  const validIds = new Set(folders.map((f) => f.id))
  const resolved: HotkeyAssignments = {}

  if (custom === null) {
    folders.slice(0, 9).forEach((folder, idx) => {
      resolved[(idx + 1) as HotkeySlot] = folder.id
    })
    return resolved
  }

  const usedFolders = new Set<string>()
  for (const slot of HOTKEY_SLOTS) {
    const folderId = custom[slot]
    if (folderId && validIds.has(folderId) && !usedFolders.has(folderId)) {
      resolved[slot] = folderId
      usedFolders.add(folderId)
    }
  }
  return resolved
}

/**
 * Assigns `folderId` to `slot` (1..9), removing any previous slot held by `folderId`
 * and replacing whatever folder previously held `slot`.
 */
export function assignFolderHotkey(
  current: HotkeyAssignments,
  folderId: string,
  slot: HotkeySlot
): HotkeyAssignments {
  const next: HotkeyAssignments = { ...current }
  for (const s of HOTKEY_SLOTS) {
    if (next[s] === folderId) {
      delete next[s]
    }
  }
  next[slot] = folderId
  return next
}

/**
 * Removes any hotkey assignment currently bound to `folderId`.
 */
export function clearFolderHotkey(
  current: HotkeyAssignments,
  folderId: string
): HotkeyAssignments {
  const next: HotkeyAssignments = { ...current }
  for (const s of HOTKEY_SLOTS) {
    if (next[s] === folderId) {
      delete next[s]
    }
  }
  return next
}

/**
 * Builds a reverse lookup from folderId -> assigned HotkeySlot (1..9).
 */
export function getFolderToHotkeyMap(assignments: HotkeyAssignments): Map<string, HotkeySlot> {
  const map = new Map<string, HotkeySlot>()
  for (const slot of HOTKEY_SLOTS) {
    const id = assignments[slot]
    if (id) map.set(id, slot)
  }
  return map
}
