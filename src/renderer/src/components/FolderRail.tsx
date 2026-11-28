import { motion } from 'framer-motion'
import { Check, Folder, Plus } from 'lucide-react'
import type { FolderLabel } from '@shared/types'

interface FolderRailProps {
  side: 'left' | 'right'
  folders: Array<{ folder: FolderLabel; hotkeyNumber?: number }>
  hoveredTargetId: string | null
  pulsedTargetId: string | null
  draggingCount: number
  onSelectFolder: (folder: FolderLabel) => void
  onOpenNewFolder?: () => void
  registerDropTarget: (id: string, el: HTMLElement | null) => void
}

export function FolderRail({
  side,
  folders,
  hoveredTargetId,
  pulsedTargetId,
  draggingCount,
  onSelectFolder,
  onOpenNewFolder,
  registerDropTarget
}: FolderRailProps) {
  return (
    <aside
      className={`postal-scroll z-10 flex w-52 shrink-0 flex-col justify-center gap-2.5 overflow-y-auto px-4 py-6 ${
        side === 'left' ? 'items-start' : 'items-end'
      }`}
    >
      <div
        className={`mb-1 px-1.5 text-[10px] font-semibold tracking-widest text-stone-400 uppercase dark:text-stone-500 ${
          side === 'right' ? 'text-right' : 'text-left'
        }`}
      >
        {side === 'left' ? 'Folders' : 'More Folders'}
      </div>

      {folders.map(({ folder, hotkeyNumber }) => {
        const isHovered = hoveredTargetId === folder.id
        const isPulsed = pulsedTargetId === folder.id

        return (
          <motion.button
            key={folder.id}
            ref={(el) => registerDropTarget(folder.id, el)}
            type="button"
            onClick={() => onSelectFolder(folder)}
            animate={
              isPulsed
                ? { scale: [1, 1.08, 1] }
                : isHovered
                  ? { scale: 1.05, x: side === 'left' ? 6 : -6 }
                  : { scale: 1, x: 0 }
            }
            transition={{ type: 'spring', stiffness: 420, damping: 24 }}
            style={{
              borderColor: isHovered || isPulsed ? folder.color : undefined,
              boxShadow: isHovered
                ? `0 10px 28px -8px ${folder.color}55`
                : isPulsed
                  ? `0 0 0 3px ${folder.color}33`
                  : undefined
            }}
            className={`group relative flex w-full items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-3 text-left transition-colors ${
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
                {isPulsed ? <Check className="h-3.5 w-3.5 stroke-[2.75]" /> : <Folder className="h-3.5 w-3.5" />}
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

            {hotkeyNumber !== undefined && (
              <span className="shrink-0 rounded-md border border-stone-900/10 bg-stone-100/80 px-1.5 py-0.5 font-mono text-[10px] font-medium text-stone-400 group-hover:text-stone-600 dark:border-white/10 dark:bg-zinc-800 dark:text-stone-500">
                {hotkeyNumber}
              </span>
            )}
          </motion.button>
        )
      })}

      {side === 'right' && onOpenNewFolder && (
        <button
          type="button"
          onClick={onOpenNewFolder}
          className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-stone-900/18 bg-transparent px-3.5 py-2.5 text-xs font-medium text-stone-500 transition hover:border-stone-900/35 hover:bg-white/60 hover:text-stone-900 dark:border-white/15 dark:text-stone-400 dark:hover:border-white/30 dark:hover:bg-zinc-800/50 dark:hover:text-stone-100"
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
