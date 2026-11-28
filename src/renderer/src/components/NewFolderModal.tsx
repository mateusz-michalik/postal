import { useEffect, useRef, useState } from 'react'
import { FolderPlus, X } from 'lucide-react'
import { FOLDER_COLOR_PALETTE } from '@shared/demoData'

interface NewFolderModalProps {
  open: boolean
  onClose: () => void
  onCreate: (name: string, color: string) => Promise<void>
}

export function NewFolderModal({ open, onClose, onCreate }: NewFolderModalProps) {
  const [name, setName] = useState('')
  const [color, setColor] = useState(FOLDER_COLOR_PALETTE[0])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (open) {
      setName('')
      setError(null)
      setColor(FOLDER_COLOR_PALETTE[Math.floor(Math.random() * FOLDER_COLOR_PALETTE.length)])
      setTimeout(() => inputRef.current?.focus(), 40)
    }
  }, [open])

  if (!open) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setError('Enter a folder name')
      return
    }
    setSubmitting(true)
    setError(null)
    try {
      await onCreate(trimmed, color)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create folder')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-3xl border border-stone-900/10 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span
              className="flex h-9 w-9 items-center justify-center rounded-2xl text-white"
              style={{ backgroundColor: color }}
            >
              <FolderPlus className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-base font-semibold text-stone-900 dark:text-stone-100">
                New Folder
              </h3>
              <p className="text-xs text-stone-400">Creates a Gmail label &amp; edge drop target</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700 dark:hover:bg-zinc-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-stone-600 dark:text-stone-300">
              Folder name
            </label>
            <input
              ref={inputRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Health, Home, Subscriptions..."
              className="mt-1.5 w-full rounded-xl border border-stone-900/15 bg-stone-50 px-3.5 py-2.5 text-sm text-stone-900 outline-none transition focus:border-[#D95D39] focus:bg-white dark:border-white/12 dark:bg-zinc-800 dark:text-stone-100 dark:focus:bg-zinc-900"
            />
            {error && <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">{error}</p>}
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-600 dark:text-stone-300">
              Accent color
            </label>
            <div className="mt-2 flex items-center gap-2">
              {FOLDER_COLOR_PALETTE.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  onClick={() => setColor(swatch)}
                  className={`h-7 w-7 rounded-full transition-transform ${
                    color === swatch ? 'scale-110 ring-2 ring-stone-900 ring-offset-2 dark:ring-white dark:ring-offset-zinc-900' : 'hover:scale-105'
                  }`}
                  style={{ backgroundColor: swatch }}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-xs font-medium text-stone-500 transition hover:bg-stone-100 hover:text-stone-800 dark:text-stone-400 dark:hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !name.trim()}
              className="rounded-xl bg-stone-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-stone-700 disabled:opacity-40 dark:bg-stone-100 dark:text-stone-900 dark:hover:bg-stone-300"
            >
              {submitting ? 'Creating...' : 'Create Folder'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
