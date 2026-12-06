import { useEffect, useRef } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  Ban,
  Calendar,
  Layers,
  Mail,
  Paperclip,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Tag,
  User,
  X
} from 'lucide-react'
import {
  countActiveFilterRules,
  DEFAULT_EMAIL_FILTER,
  UNLABELLED_FILTER_ID
} from '@shared/filtering'
import type { EmailFilterCriteria, FilterAgePreset, FolderLabel } from '@shared/types'

interface FilterBarProps {
  open: boolean
  filter: EmailFilterCriteria
  labels: FolderLabel[]
  matchCount: number
  totalInboxCount: number
  onChange: (next: EmailFilterCriteria) => void
  onReset: () => void
  onClose: () => void
}

export function FilterBar({
  open,
  filter,
  labels,
  matchCount,
  totalInboxCount,
  onChange,
  onReset,
  onClose
}: FilterBarProps) {
  const queryInputRef = useRef<HTMLInputElement | null>(null)
  const activeCount = countActiveFilterRules(filter)

  useEffect(() => {
    if (open) {
      setTimeout(() => queryInputRef.current?.focus(), 60)
    }
  }, [open])

  const patch = (partial: Partial<EmailFilterCriteria>) => {
    onChange({ ...filter, ...partial })
  }

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape' || e.key === 'Enter') {
      e.preventDefault()
      ;(e.currentTarget as HTMLInputElement).blur()
    }
  }

  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className="relative z-15 shrink-0 overflow-hidden border-b border-stone-900/10 bg-white/90 backdrop-blur-md dark:border-white/10 dark:bg-zinc-900/90"
        >
          <div className="mx-auto flex max-w-[1400px] flex-col gap-2.5 px-5 py-3">
            {/* Row 1: Text search, Exclude, From (Is / Not), and Match Summary */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Contains */}
              <div className="flex min-w-[200px] flex-1 items-center gap-2 rounded-xl border border-stone-900/12 bg-stone-50/90 px-3 py-1.5 text-xs focus-within:border-[#D95D39] focus-within:bg-white dark:border-white/12 dark:bg-zinc-800/80 dark:focus-within:bg-zinc-900">
                <Search className="h-3.5 w-3.5 shrink-0 text-stone-400" />
                <input
                  ref={queryInputRef}
                  type="text"
                  value={filter.query}
                  onChange={(e) => patch({ query: e.target.value })}
                  onKeyDown={handleInputKeyDown}
                  placeholder="Contains (comma = OR, e.g. myki, uber)..."
                  className="w-full bg-transparent text-stone-900 outline-none placeholder:text-stone-400 dark:text-stone-100"
                />
                {filter.query && (
                  <button
                    type="button"
                    onClick={() => patch({ query: '' })}
                    className="text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              {/* Exclude */}
              <div
                className={`flex min-w-[170px] flex-1 items-center gap-2 rounded-xl border px-3 py-1.5 text-xs focus-within:bg-white dark:focus-within:bg-zinc-900 ${
                  filter.excludeQuery.trim()
                    ? 'border-rose-500/40 bg-rose-50/50 dark:border-rose-500/35 dark:bg-rose-950/25'
                    : 'border-stone-900/12 bg-stone-50/90 dark:border-white/12 dark:bg-zinc-800/80'
                }`}
              >
                <Ban className="h-3.5 w-3.5 shrink-0 text-rose-500/75" />
                <input
                  type="text"
                  value={filter.excludeQuery}
                  onChange={(e) => patch({ excludeQuery: e.target.value })}
                  onKeyDown={handleInputKeyDown}
                  placeholder="Exclude words (e.g. warranty, refund)..."
                  className="w-full bg-transparent text-stone-900 outline-none placeholder:text-stone-400 dark:text-stone-100"
                />
                {filter.excludeQuery && (
                  <button
                    type="button"
                    onClick={() => patch({ excludeQuery: '' })}
                    className="text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              {/* From (Is / Not) */}
              <div className="flex min-w-[200px] flex-1 items-center gap-1.5 rounded-xl border border-stone-900/12 bg-stone-50/90 py-1 pr-2.5 pl-1.5 text-xs focus-within:border-[#D95D39] focus-within:bg-white dark:border-white/12 dark:bg-zinc-800/80 dark:focus-within:bg-zinc-900">
                <button
                  type="button"
                  onClick={() =>
                    patch({ fromMode: filter.fromMode === 'include' ? 'exclude' : 'include' })
                  }
                  className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold transition ${
                    filter.fromMode === 'exclude'
                      ? 'bg-rose-500/15 text-rose-700 dark:bg-rose-500/25 dark:text-rose-300'
                      : 'bg-stone-200/80 text-stone-700 hover:bg-stone-300/70 dark:bg-zinc-700 dark:text-stone-200'
                  }`}
                  title="Click to switch between 'From is' and 'From is not'"
                >
                  <User className="h-3 w-3" />
                  {filter.fromMode === 'include' ? 'From' : 'Not from'}
                </button>
                <input
                  type="text"
                  value={filter.fromQuery}
                  onChange={(e) => patch({ fromQuery: e.target.value })}
                  onKeyDown={handleInputKeyDown}
                  placeholder="sender or domain..."
                  className="w-full bg-transparent text-stone-900 outline-none placeholder:text-stone-400 dark:text-stone-100"
                />
                {filter.fromQuery && (
                  <button
                    type="button"
                    onClick={() => patch({ fromQuery: '' })}
                    className="text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              {/* Close Filter Bar */}
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-stone-400 transition hover:bg-stone-200/70 hover:text-stone-800 dark:hover:bg-zinc-800 dark:hover:text-stone-100"
                title="Hide filter bar (F)"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Row 2: Label, Attachments, Age, Unread, Stack Mode & Live Count */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                {/* Label filter (Has / Without) */}
                <div className="flex items-center gap-1 rounded-xl border border-stone-900/12 bg-stone-50/90 py-1 pr-2 pl-1.5 dark:border-white/12 dark:bg-zinc-800/80">
                  <button
                    type="button"
                    onClick={() =>
                      patch({ labelMode: filter.labelMode === 'include' ? 'exclude' : 'include' })
                    }
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold transition ${
                      filter.labelMode === 'exclude'
                        ? 'bg-rose-500/15 text-rose-700 dark:bg-rose-500/25 dark:text-rose-300'
                        : 'bg-stone-200/80 text-stone-700 dark:bg-zinc-700 dark:text-stone-200'
                    }`}
                    title="Click to switch between 'Has label' and 'Without label'"
                  >
                    <Tag className="h-3 w-3" />
                    {filter.labelMode === 'include' ? 'Has' : 'Without'}
                  </button>
                  <select
                    value={filter.labelId}
                    onChange={(e) => patch({ labelId: e.target.value })}
                    className="max-w-[140px] bg-transparent text-xs font-medium text-stone-800 outline-none dark:text-stone-200"
                  >
                    <option value="">Any label</option>
                    <option value={UNLABELLED_FILTER_ID}>No user labels</option>
                    {labels.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Attachments 3-way pill */}
                <div className="flex items-center rounded-xl border border-stone-900/10 bg-stone-100/90 p-0.5 dark:border-white/10 dark:bg-zinc-800/80">
                  {(
                    [
                      ['any', 'Any files'],
                      ['with', 'With files'],
                      ['without', 'No files']
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => patch({ attachments: val })}
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium transition ${
                        filter.attachments === val
                          ? 'bg-white text-stone-900 shadow-xs dark:bg-zinc-700 dark:text-white'
                          : 'text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200'
                      }`}
                    >
                      {val === 'with' && <Paperclip className="h-3 w-3 text-amber-600 dark:text-amber-400" />}
                      {lbl}
                    </button>
                  ))}
                </div>

                {/* Age / Date preset */}
                <div className="flex items-center gap-1.5 rounded-xl border border-stone-900/12 bg-stone-50/90 px-2.5 py-1 dark:border-white/12 dark:bg-zinc-800/80">
                  <Calendar className="h-3.5 w-3.5 text-stone-400" />
                  <select
                    value={filter.age}
                    onChange={(e) => patch({ age: e.target.value as FilterAgePreset })}
                    className="bg-transparent text-xs font-medium text-stone-800 outline-none dark:text-stone-200"
                  >
                    <option value="any">Any time</option>
                    <option value="newer_30d">Last 30 days</option>
                    <option value="older_1y">Older than 1 year</option>
                    <option value="older_3y">Older than 3 years</option>
                    <option value="older_5y">Older than 5 years</option>
                    <option value="before_year">Before year...</option>
                  </select>
                  {filter.age === 'before_year' && (
                    <input
                      type="number"
                      min={1995}
                      max={2030}
                      value={filter.beforeYear ?? 2020}
                      onChange={(e) => patch({ beforeYear: Number(e.target.value) || 2020 })}
                      onKeyDown={handleInputKeyDown}
                      className="w-16 rounded-md border border-stone-900/15 bg-white px-1.5 py-0.5 font-mono text-xs text-stone-900 outline-none focus:border-[#D95D39] dark:border-white/15 dark:bg-zinc-900 dark:text-stone-100"
                    />
                  )}
                </div>

                {/* Unread toggle */}
                <button
                  type="button"
                  onClick={() => patch({ unreadOnly: !filter.unreadOnly })}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-medium transition ${
                    filter.unreadOnly
                      ? 'border-[#D95D39] bg-[#D95D39]/12 text-[#C24A27] dark:bg-[#D95D39]/22 dark:text-[#F28C6E]'
                      : 'border-stone-900/10 bg-stone-50/90 text-stone-500 hover:text-stone-900 dark:border-white/10 dark:bg-zinc-800/80 dark:text-stone-400 dark:hover:text-stone-200'
                  }`}
                >
                  <Mail className="h-3 w-3" />
                  Unread only
                </button>
              </div>

              {/* Right: Live count, Single Stack vs Keep Stacks, Clear */}
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-stone-100 px-2.5 py-1 text-[11px] font-semibold text-stone-700 dark:bg-zinc-800 dark:text-stone-200">
                  <SlidersHorizontal className="h-3 w-3 text-[#D95D39]" />
                  {activeCount > 0 ? (
                    <>
                      {matchCount.toLocaleString()}{' '}
                      {matchCount === 1 ? 'match' : 'matches'}
                    </>
                  ) : (
                    <span className="font-normal text-stone-400">
                      {totalInboxCount.toLocaleString()} in inbox
                    </span>
                  )}
                </span>

                {/* Single custom stack vs filtered normal stacks */}
                <div
                  className="flex items-center rounded-xl border border-stone-900/10 bg-stone-100/90 p-0.5 dark:border-white/10 dark:bg-zinc-800/80"
                  title="Combine all matching emails into one stack to move/trash together, or browse matching stacks normally"
                >
                  <button
                    type="button"
                    onClick={() => patch({ combineIntoSingleStack: true })}
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium transition ${
                      filter.combineIntoSingleStack
                        ? 'bg-[#D95D39] text-white shadow-xs'
                        : 'text-stone-500 hover:text-stone-800 dark:text-stone-400'
                    }`}
                  >
                    <Layers className="h-3 w-3" />
                    1 Stack
                  </button>
                  <button
                    type="button"
                    onClick={() => patch({ combineIntoSingleStack: false })}
                    className={`rounded-lg px-2 py-0.5 text-[11px] font-medium transition ${
                      !filter.combineIntoSingleStack
                        ? 'bg-white text-stone-900 shadow-xs dark:bg-zinc-700 dark:text-white'
                        : 'text-stone-500 hover:text-stone-800 dark:text-stone-400'
                    }`}
                  >
                    Keep stacks
                  </button>
                </div>

                {activeCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onReset()
                      onChange({ ...DEFAULT_EMAIL_FILTER, combineIntoSingleStack: filter.combineIntoSingleStack })
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-stone-900/12 px-2.5 py-1 text-[11px] font-medium text-stone-600 transition hover:bg-stone-100 hover:text-stone-900 dark:border-white/12 dark:text-stone-300 dark:hover:bg-zinc-800"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Clear
                  </button>
                )}
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
