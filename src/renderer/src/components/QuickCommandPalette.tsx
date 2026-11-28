import { useEffect, useMemo, useRef, useState } from 'react'
import { Folder, Search } from 'lucide-react'
import type { FolderLabel } from '@shared/types'

interface QuickCommandPaletteProps {
  open: boolean
  folders: FolderLabel[]
  stackSize: number
  onClose: () => void
  onSelectFolder: (folder: FolderLabel) => void
}

export function QuickCommandPalette({
  open,
  folders,
  stackSize,
  onClose,
  onSelectFolder
}: QuickCommandPaletteProps) {
  const [query, setQuery] = useState('')
  const [selectedIdx, setSelectedIdx] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (open) {
      setQuery('')
      setSelectedIdx(0)
      setTimeout(() => inputRef.current?.focus(), 20)
    }
  }, [open])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return folders
    return folders.filter((f) => f.name.toLowerCase().includes(q))
  }, [folders, query])

  useEffect(() => {
    setSelectedIdx(0)
  }, [query])

  if (!open) return null

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIdx((i) => Math.min(filtered.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIdx((i) => Math.max(0, i - 1))
    } else if (e.key === 'Enter' && filtered[selectedIdx]) {
      e.preventDefault()
      onSelectFolder(filtered[selectedIdx])
      onClose()
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 pt-28 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-3xl border border-stone-900/12 bg-white shadow-2xl dark:border-white/12 dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-stone-900/8 px-4 py-3.5 dark:border-white/8">
          <Search className="h-4 w-4 text-stone-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={`Move ${stackSize === 1 ? 'this email' : `all ${stackSize} emails`} to folder...`}
            className="w-full bg-transparent text-sm text-stone-900 outline-none placeholder:text-stone-400 dark:text-stone-100"
          />
          <kbd className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[10px] text-stone-400 dark:bg-zinc-800">
            ESC
          </kbd>
        </div>

        <div className="postal-scroll max-h-64 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="py-6 text-center text-xs text-stone-400">No matching folders</div>
          ) : (
            filtered.map((folder, idx) => (
              <button
                key={folder.id}
                type="button"
                onClick={() => {
                  onSelectFolder(folder)
                  onClose()
                }}
                onMouseEnter={() => setSelectedIdx(idx)}
                className={`flex w-full items-center justify-between rounded-2xl px-3 py-2.5 text-left text-sm transition ${
                  idx === selectedIdx
                    ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                    : 'text-stone-700 hover:bg-stone-100 dark:text-stone-200 dark:hover:bg-zinc-800'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span
                    className="flex h-6 w-6 items-center justify-center rounded-lg text-white"
                    style={{ backgroundColor: folder.color }}
                  >
                    <Folder className="h-3.5 w-3.5" />
                  </span>
                  <span className="font-medium">{folder.name}</span>
                </span>
                <span className="text-[11px] opacity-60">↵ Enter</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
