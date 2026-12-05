import { useEffect, useRef } from 'react'
import { motion } from 'framer-motion'
import { Check, Folder, Hash, Plus, X } from 'lucide-react'
import { HOTKEY_SLOTS, type HotkeyAssignments, type HotkeySlot } from '@shared/hotkeys'
import type { FolderLabel } from '@shared/types'

interface FolderRailProps {
  side: 'left' | 'right'
  folders: Array<{ folder: FolderLabel; hotkeyNumber?: HotkeySlot }>
  allFolders: FolderLabel[]
  hotkeyAssignments: HotkeyAssignments
  editingHotkeyFolderId: string | null
  hoveredTargetId: string | null
  pulsedTargetId: string | null
  draggingCount: number
  onSelectFolder: (folder: FolderLabel) => void
  onOpenHotkeyPicker: (folderId: string | null) => void
  onAssignHotkey: (folderId: string, slot: HotkeySlot) => void
  onClearHotkey: (folderId: string) => void
  onOpenNewFolder?: () => void
  registerDropTarget: (id: string, el: HTMLElement | null) => void
}

export function FolderRail({
  side,
  folders,
  allFolders,
  hotkeyAssignments,
  editingHotkeyFolderId,
  hoveredTargetId,
  pulsedTargetId,
  draggingCount,
  onSelectFolder,
  onOpenHotkeyPicker,
  onAssignHotkey,
  onClearHotkey,
  onOpenNewFolder,
  registerDropTarget
}: FolderRailProps) {
  const popoverRef = useRef<HTMLDivElement | null>(null)

  // Allow tapping 1-9 / Backspace / Escape while the hotkey picker is open for this rail
  const activeEditingInThisRail = folders.some((f) => f.folder.id === editingHotkeyFolderId)

  useEffect(() => {
    if (!activeEditingInThisRail || !editingHotkeyFolderId) return

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onOpenHotkeyPicker(null)
        return
      }
      if (e.key >= '1' && e.key <= '9') {
        e.preventDefault()
        e.stopPropagation()
        onAssignHotkey(editingHotkeyFolderId, Number(e.key) as HotkeySlot)
        onOpenHotkeyPicker(null)
        return
      }
      if (e.key === 'Backspace' || e.key === 'Delete' || e.key === '0') {
        e.preventDefault()
        e.stopPropagation()
        onClearHotkey(editingHotkeyFolderId)
        onOpenHotkeyPicker(null)
      }
    }

    const onPointerDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onOpenHotkeyPicker(null)
      }
    }

    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('mousedown', onPointerDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('mousedown', onPointerDown)
    }
  }, [
    activeEditingInThisRail,
    editingHotkeyFolderId,
    onAssignHotkey,
    onClearHotkey,
    onOpenHotkeyPicker
  ])

  const folderNameById = new Map(allFolders.map((f) => [f.id, f.name]))
  const hasHotkeysInRail = folders.some((f) => f.hotkeyNumber !== undefined)
  const firstUnpinnedIdx = hasHotkeysInRail
    ? folders.findIndex((f) => f.hotkeyNumber === undefined)
    : -1

  return (
    <aside
      className={`postal-scroll z-10 flex w-56 shrink-0 flex-col gap-2.5 overflow-y-auto px-4 py-6 ${
        folders.length <= 7 ? 'justify-center' : 'justify-start'
      } ${side === 'left' ? 'items-start' : 'items-end'}`}
    >
      <div
        className={`mb-0.5 flex w-full items-center justify-between px-1.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase dark:text-stone-500`}
      >
        <span>
          {side === 'left' ? (hasHotkeysInRail ? 'Hotkeys 1–9' : 'Folders') : 'More Folders'}
        </span>
        <span className="font-normal normal-case tracking-normal opacity-75">Click # to bind</span>
      </div>

      {folders.map(({ folder, hotkeyNumber }, idx) => {
        const isHovered = hoveredTargetId === folder.id
        const isPulsed = pulsedTargetId === folder.id
        const isEditingHotkey = editingHotkeyFolderId === folder.id
        const showOverflowDivider = idx === firstUnpinnedIdx && idx > 0

        return (
          <div key={folder.id} className="relative w-full">
            {showOverflowDivider && (
              <div className="mb-2.5 mt-1 flex items-center gap-2 px-1.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase dark:text-stone-500">
                <span>Other Folders</span>
                <span className="h-px flex-1 bg-stone-900/10 dark:bg-white/10" />
              </div>
            )}
            <motion.div
              ref={(el) => registerDropTarget(folder.id, el)}
              role="button"
              tabIndex={0}
              onClick={() => onSelectFolder(folder)}
              onContextMenu={(e) => {
                e.preventDefault()
                onOpenHotkeyPicker(isEditingHotkey ? null : folder.id)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onSelectFolder(folder)
              }}
              animate={
                isPulsed
                  ? { scale: [1, 1.08, 1] }
                  : isHovered
                    ? { scale: 1.05, x: side === 'left' ? 6 : -6 }
                    : { scale: 1, x: 0 }
              }
              transition={{ type: 'spring', stiffness: 420, damping: 24 }}
              style={{
                borderColor: isHovered || isPulsed || isEditingHotkey ? folder.color : undefined,
                boxShadow: isHovered
                  ? `0 10px 28px -8px ${folder.color}55`
                  : isPulsed
                    ? `0 0 0 3px ${folder.color}33`
                    : undefined
              }}
              className={`group relative flex w-full cursor-pointer items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-left transition-colors ${
                isHovered
                  ? 'bg-white text-stone-950 dark:bg-zinc-800 dark:text-white'
                  : 'border-stone-900/8 bg-white/80 text-stone-800 hover:border-stone-900/20 hover:bg-white dark:border-white/8 dark:bg-zinc-900/75 dark:text-stone-200 dark:hover:border-white/20 dark:hover:bg-zinc-800/90'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-white shadow-xs transition-transform group-hover:scale-105"
                  style={{ backgroundColor: folder.color }}
                >
                  {isPulsed ? (
                    <Check className="h-3.5 w-3.5 stroke-[2.75]" />
                  ) : (
                    <Folder className="h-3.5 w-3.5" />
                  )}
                </span>
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-semibold leading-tight">
                    {folder.name}
                  </div>
                  <div className="mt-0.5 text-[11px] text-stone-400 dark:text-stone-500">
                    {isHovered && draggingCount > 0
                      ? `Drop ${draggingCount} here`
                      : folder.messageCount
                        ? `${folder.messageCount.toLocaleString()} filed`
                        : 'Say name or drop'}
                  </div>
                </div>
              </div>

              {/* Clickable hotkey badge — click to assign/change 1–9 */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onOpenHotkeyPicker(isEditingHotkey ? null : folder.id)
                }}
                title={
                  hotkeyNumber !== undefined
                    ? `Hotkey ${hotkeyNumber} — click to change or clear`
                    : 'Assign a number key (1–9)'
                }
                className={`flex h-6 min-w-[24px] shrink-0 items-center justify-center rounded-md border px-1.5 font-mono text-[10px] font-semibold transition ${
                  isEditingHotkey
                    ? 'border-[#D95D39] bg-[#D95D39] text-white'
                    : hotkeyNumber !== undefined
                      ? 'border-stone-900/12 bg-stone-100 text-stone-700 hover:border-[#D95D39] hover:text-[#D95D39] dark:border-white/12 dark:bg-zinc-800 dark:text-stone-200 dark:hover:border-[#D95D39] dark:hover:text-[#F28C6E]'
                      : 'border-dashed border-stone-900/15 bg-transparent text-stone-400 opacity-0 group-hover:opacity-100 hover:border-[#D95D39] hover:text-[#D95D39] dark:border-white/15 dark:text-stone-500'
                }`}
              >
                {hotkeyNumber !== undefined ? hotkeyNumber : <Hash className="h-3 w-3" />}
              </button>
            </motion.div>

            {/* Inline 1–9 Hotkey Picker Popover */}
            {isEditingHotkey && (
              <div
                ref={popoverRef}
                onClick={(e) => e.stopPropagation()}
                className="mt-1.5 rounded-2xl border border-stone-900/12 bg-white p-2.5 shadow-xl dark:border-white/12 dark:bg-zinc-900"
              >
                <div className="mb-2 flex items-center justify-between text-[10px] font-medium text-stone-500 dark:text-stone-400">
                  <span>Pick or press 1–9</span>
                  <button
                    type="button"
                    onClick={() => onOpenHotkeyPicker(null)}
                    className="rounded p-0.5 hover:bg-stone-100 dark:hover:bg-zinc-800"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1">
                  {HOTKEY_SLOTS.map((slot) => {
                    const ownerId = hotkeyAssignments[slot]
                    const isCurrent = ownerId === folder.id
                    const ownerName = ownerId ? folderNameById.get(ownerId) : undefined

                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => {
                          onAssignHotkey(folder.id, slot)
                          onOpenHotkeyPicker(null)
                        }}
                        title={
                          isCurrent
                            ? `Assigned to ${folder.name}`
                            : ownerName
                              ? `Currently "${ownerName}" — click to reassign to "${folder.name}"`
                              : `Assign key ${slot} to "${folder.name}"`
                        }
                        className={`flex flex-col items-center justify-center rounded-lg border py-1 font-mono text-xs font-semibold transition ${
                          isCurrent
                            ? 'border-[#D95D39] bg-[#D95D39] text-white'
                            : ownerName
                              ? 'border-stone-900/8 bg-stone-50 text-stone-500 hover:border-[#D95D39] hover:text-stone-900 dark:border-white/8 dark:bg-zinc-800/70 dark:text-stone-400 dark:hover:text-white'
                              : 'border-stone-900/12 bg-white text-stone-800 hover:border-[#D95D39] hover:bg-[#D95D39]/10 dark:border-white/12 dark:bg-zinc-800 dark:text-stone-100'
                        }`}
                      >
                        <span>{slot}</span>
                        {ownerName && !isCurrent && (
                          <span className="max-w-[44px] truncate font-sans text-[8px] font-normal opacity-65">
                            {ownerName}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>

                {hotkeyNumber !== undefined && (
                  <button
                    type="button"
                    onClick={() => {
                      onClearHotkey(folder.id)
                      onOpenHotkeyPicker(null)
                    }}
                    className="mt-1.5 w-full rounded-lg border border-stone-900/10 py-1 text-[10px] font-medium text-stone-500 transition hover:bg-stone-100 hover:text-stone-900 dark:border-white/10 dark:text-stone-400 dark:hover:bg-zinc-800 dark:hover:text-stone-100"
                  >
                    Clear hotkey
                  </button>
                )}
              </div>
            )}
          </div>
        )
      })}

      {side === 'right' && onOpenNewFolder && (
        <button
          type="button"
          onClick={onOpenNewFolder}
          className="mt-1 flex w-full shrink-0 items-center justify-center gap-1.5 rounded-2xl border border-dashed border-stone-900/18 bg-transparent px-3.5 py-2.5 text-xs font-medium text-stone-500 transition hover:border-stone-900/35 hover:bg-white/60 hover:text-stone-900 dark:border-white/15 dark:text-stone-400 dark:hover:border-white/30 dark:hover:bg-zinc-800/50 dark:hover:text-stone-100"
        >
          <Plus className="h-3.5 w-3.5" />
          New Folder
          <kbd className="ml-1 rounded bg-stone-200/70 px-1 py-0.5 font-mono text-[10px] text-stone-500 dark:bg-zinc-800 dark:text-stone-400">
            N
          </kbd>
        </button>
      )}
    </aside>
  )
}
