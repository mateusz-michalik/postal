import { describe, expect, it } from 'vitest'
import { createDemoFolders } from '@shared/demoData'
import {
  assignFolderHotkey,
  clearFolderHotkey,
  getFolderToHotkeyMap,
  resolveHotkeyAssignments
} from '@shared/hotkeys'

const { railFolders } = createDemoFolders()

describe('folder hotkeys', () => {
  it('defaults to assigning 1..N to the first up-to-9 folders when no custom map exists', () => {
    const resolved = resolveHotkeyAssignments(railFolders, null)
    expect(resolved[1]).toBe(railFolders[0].id)
    expect(resolved[6]).toBe(railFolders[5].id)
    expect(resolved[7]).toBeUndefined()
  })

  it('reassigns a folder cleanly without duplicate bindings and steals occupied slots', () => {
    const initial = resolveHotkeyAssignments(railFolders, null)
    // Move Kids (currently 4) onto slot 1 (currently Shopping)
    const updated = assignFolderHotkey(initial, 'lbl_kids', 1)

    expect(updated[1]).toBe('lbl_kids')
    expect(updated[4]).toBeUndefined()

    const reverse = getFolderToHotkeyMap(updated)
    expect(reverse.get('lbl_kids')).toBe(1)
    expect(reverse.get('lbl_shopping')).toBeUndefined()
  })

  it('clears a folder hotkey and drops stale folder IDs on resolve', () => {
    const custom = { 1: 'lbl_kids', 2: 'lbl_deleted_old_folder', 9: 'lbl_travel' }
    const resolved = resolveHotkeyAssignments(railFolders, custom)
    expect(resolved[1]).toBe('lbl_kids')
    expect(resolved[2]).toBeUndefined()
    expect(resolved[9]).toBe('lbl_travel')

    const cleared = clearFolderHotkey(resolved, 'lbl_kids')
    expect(cleared[1]).toBeUndefined()
    expect(cleared[9]).toBe('lbl_travel')
  })
})
